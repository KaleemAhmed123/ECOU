import "dotenv/config";
import { PrismaClient, type ProductCategory } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { COUNTIES, COUNTY_ADJACENCY, CITIES } from "./data/geography";
import { PRODUCTS } from "./data/products";

// Prisma 7 has no implicit datasource — the client only connects through a
// driver adapter, so the seed builds its own rather than importing the app's
// singleton (which is Next-specific and caches on globalThis).
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Deterministic PRNG (mulberry32) so re-seeding produces identical data — makes
// the demo reproducible and keeps screenshots/scripts valid between runs.
function rng(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20260807);

const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const round2 = (n: number) => Math.round(n * 100) / 100;

function sample<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < n && copy.length) {
    out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  }
  return out;
}

const FARM_PREFIXES = [
  "Ferma", "Livada", "Grădina", "Agro", "Bio", "Podgoria", "Solarii", "Recolta",
];
const FAMILY_NAMES = [
  "Popescu", "Ionescu", "Popa", "Radu", "Dumitru", "Stan", "Stoica", "Gheorghe",
  "Marin", "Tudor", "Barbu", "Nistor", "Munteanu", "Ciobanu", "Matei", "Lungu",
  "Florea", "Vasile", "Toma", "Georgescu", "Dobre", "Sandu", "Costache", "Iliescu",
];
const FIRST_NAMES = [
  "Andrei", "Maria", "Ion", "Elena", "Mihai", "Ana", "Vasile", "Ioana",
  "Cristian", "Gabriela", "Nicolae", "Daniela", "Florin", "Alina", "Bogdan",
];

/** Romanian mobile numbers are +407xx xxx xxx. These are fictional. */
function fakePhone(i: number) {
  const body = String(20000000 + Math.floor(rand() * 59999999)).slice(0, 8);
  return `+407${body.slice(0, 8)}`.slice(0, 13) + (i % 10);
}

async function main() {
  console.log("Clearing existing data…");
  await prisma.smsLog.deleteMany();
  await prisma.buyerRequest.deleteMany();
  await prisma.producerListing.deleteMany();
  await prisma.producer.deleteMany();
  await prisma.product.deleteMany();
  await prisma.countyAdjacency.deleteMany();
  await prisma.city.deleteMany();
  await prisma.county.deleteMany();

  // ------------------------------------------------------------- geography
  console.log(`Seeding ${COUNTIES.length} counties…`);
  await prisma.county.createMany({ data: COUNTIES });
  const counties = await prisma.county.findMany();
  const countyBySlug = new Map(counties.map((c) => [c.slug, c]));

  console.log(`Seeding county adjacency (${COUNTY_ADJACENCY.length} edges → both directions)…`);
  const edges: { countyId: number; adjacentId: number }[] = [];
  for (const [a, b] of COUNTY_ADJACENCY) {
    const ca = countyBySlug.get(a);
    const cb = countyBySlug.get(b);
    if (!ca || !cb) throw new Error(`Unknown county in adjacency edge: ${a} <-> ${b}`);
    edges.push({ countyId: ca.id, adjacentId: cb.id });
    edges.push({ countyId: cb.id, adjacentId: ca.id });
  }
  await prisma.countyAdjacency.createMany({ data: edges, skipDuplicates: true });

  console.log(`Seeding ${CITIES.length} cities…`);
  await prisma.city.createMany({
    data: CITIES.map((c) => {
      const county = countyBySlug.get(c.countySlug);
      if (!county) throw new Error(`Unknown county for city ${c.name}: ${c.countySlug}`);
      return { name: c.name, slug: c.slug, countyId: county.id };
    }),
  });
  const cities = await prisma.city.findMany();
  const cityBySlug = new Map(cities.map((c) => [c.slug, c]));

  // --------------------------------------------------------------- catalog
  console.log(`Seeding ${PRODUCTS.length} products…`);
  await prisma.product.createMany({
    data: PRODUCTS.map((p) => ({
      name: p.name,
      slug: p.slug,
      category: p.category as ProductCategory,
      aliases: p.aliases,
      imported: p.imported ?? false,
      seasonMonths: p.season ?? [],
    })),
  });
  const products = await prisma.product.findMany();
  const productBySlug = new Map(products.map((p) => [p.slug, p]));
  const priceBySlug = new Map(PRODUCTS.map((p) => [p.slug, p.price]));

  const localProducts = PRODUCTS.filter((p) => !p.imported);
  const importedProducts = PRODUCTS.filter((p) => p.imported);

  // ------------------------------------------------------------- producers
  const demoCities = CITIES.filter((c) => c.demo);
  const spilloverCities = CITIES.filter((c) => !c.demo).slice(0, 12);

  type NewProducer = {
    name: string;
    contactName: string;
    phone: string;
    type: "GROWER" | "DISTRIBUTOR";
    cityId: number;
    countyId: number;
  };
  const producers: NewProducer[] = [];
  let phoneSeq = 0;

  const makeName = () => `${pick(FARM_PREFIXES)} ${pick(FAMILY_NAMES)}`;
  const makeContact = () => `${pick(FIRST_NAMES)} ${pick(FAMILY_NAMES)}`;

  for (const city of demoCities) {
    const c = cityBySlug.get(city.slug)!;
    for (let i = 0; i < 7; i++) {
      producers.push({
        name: makeName(),
        contactName: makeContact(),
        phone: fakePhone(phoneSeq++),
        type: "GROWER",
        cityId: c.id,
        countyId: c.countyId,
      });
    }
    // One importer per demo city, so "bananas in Timișoara" resolves.
    producers.push({
      name: `Import Fruct ${pick(FAMILY_NAMES)}`,
      contactName: makeContact(),
      phone: fakePhone(phoneSeq++),
      type: "DISTRIBUTOR",
      cityId: c.id,
      countyId: c.countyId,
    });
  }

  for (const city of spilloverCities) {
    const c = cityBySlug.get(city.slug)!;
    producers.push({
      name: makeName(),
      contactName: makeContact(),
      phone: fakePhone(phoneSeq++),
      type: "GROWER",
      cityId: c.id,
      countyId: c.countyId,
    });
  }

  // The live-demo producer: if DEMO_PHONE_NUMBER is set, plant a producer with
  // that real number in every demo city, stocking a broad catalog. Whatever the
  // client asks for on stage, this one matches and a real phone buzzes.
  const demoPhone = process.env.DEMO_PHONE_NUMBER?.trim();
  const demoProducerNames = new Set<string>();
  if (demoPhone) {
    for (const city of demoCities) {
      const c = cityBySlug.get(city.slug)!;
      const name = `Ferma Model ${city.name}`;
      demoProducerNames.add(name);
      producers.push({
        name,
        contactName: "Demo Contact",
        phone: demoPhone,
        type: "DISTRIBUTOR", // carries both local and imported lines
        cityId: c.id,
        countyId: c.countyId,
      });
    }
    console.log(`Demo producers will use real number ${demoPhone}`);
  } else {
    console.log("DEMO_PHONE_NUMBER not set — all SMS will go through the mock provider.");
  }

  console.log(`Seeding ${producers.length} producers…`);
  await prisma.producer.createMany({ data: producers });
  const savedProducers = await prisma.producer.findMany();

  // -------------------------------------------------------------- listings
  const listings: {
    producerId: number;
    productId: number;
    pricePerKg: number;
    stockKg: number;
    status: "AVAILABLE" | "OUT_OF_STOCK" | "SEASONAL_OFF";
  }[] = [];

  for (const p of savedProducers) {
    const isDemo = demoProducerNames.has(p.name);

    let pool;
    if (isDemo) {
      // Broad coverage so the live-SMS producer matches almost any query.
      pool = [...sample(localProducts, 22), ...importedProducts];
    } else if (p.type === "DISTRIBUTOR") {
      pool = [...importedProducts, ...sample(localProducts, 4)];
    } else {
      pool = sample(localProducts, Math.floor(between(5, 13)));
    }

    for (const prod of pool) {
      const dbProduct = productBySlug.get(prod.slug);
      if (!dbProduct) continue;
      const [lo, hi] = priceBySlug.get(prod.slug)!;
      listings.push({
        producerId: p.id,
        productId: dbProduct.id,
        pricePerKg: round2(between(lo, hi)),
        stockKg: Math.round(between(50, 4000)),
        // A few out-of-stock rows so the admin panel looks real. Never filtered on.
        status: !isDemo && rand() < 0.08 ? "OUT_OF_STOCK" : "AVAILABLE",
      });
    }
  }

  console.log(`Seeding ${listings.length} producer listings…`);
  await prisma.producerListing.createMany({ data: listings, skipDuplicates: true });

  console.log("\nSeed complete:");
  console.log(`  counties   ${await prisma.county.count()}`);
  console.log(`  cities     ${await prisma.city.count()}`);
  console.log(`  products   ${await prisma.product.count()}`);
  console.log(`  producers  ${await prisma.producer.count()}`);
  console.log(`  listings   ${await prisma.producerListing.count()}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
