import "dotenv/config";
import { PrismaClient, type ProductCategory } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { COUNTIES, COUNTY_ADJACENCY, CITIES } from "./data/geography";
import { PRODUCTS, STAPLE_SLUGS } from "./data/products";
import { configuredDemoPhones, normalizeProducerPhone } from "../src/lib/phone.ts";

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

/**
 * Fictional Romanian mobile numbers: +40 7xx xxx xxx — nine digits after the
 * country code, the first of them a 7.
 *
 * The previous version emitted ten. `+407` is already four characters, so the
 * `.slice(0, 13)` meant to trim before the counter was appended did nothing,
 * and every seeded producer ended up one digit too long. It went unnoticed
 * because producer numbers are handed straight to the SMS provider and the mock
 * provider accepts anything — it would only have surfaced as a wall of Twilio
 * errors on the day. The assertion below is there so it cannot come back.
 */
function fakePhone(i: number) {
  const body = String(Math.floor(rand() * 10_000_000)).padStart(7, "0");
  return `+407${body}${i % 10}`;
}

async function main() {
  // TRUNCATE ... RESTART IDENTITY, not deleteMany.
  //
  // deleteMany leaves the sequences where they are, so every reseed handed the
  // same rows brand new ids — Apples went 1, then 62, then 123. That quietly
  // breaks anything holding an id from before the reseed: a browser tab still
  // showing the old catalog renders empty dropdowns, because the ids the API
  // now returns match none of the options it was given.
  //
  // Restarting identity makes the ids as deterministic as the rest of the data,
  // which is what the README has been claiming all along.
  console.log("Clearing existing data…");
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "SmsLog", "BuyerRequest", "ProducerListing", "Producer",
      "Product", "CountyAdjacency", "City", "County"
    RESTART IDENTITY CASCADE
  `);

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
      nameRo: p.nameRo,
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
  const stapleSet = new Set(STAPLE_SLUGS);
  const staples = localProducts.filter((p) => stapleSet.has(p.slug));
  const specialties = localProducts.filter((p) => !stapleSet.has(p.slug));

  // ------------------------------------------------------------- producers
  const demoCities = CITIES.filter((c) => c.demo);
  // Every remaining city gets producers too, so no county is empty. Widening to
  // neighbours only helps if the neighbours have someone in them.
  const spilloverCities = CITIES.filter((c) => !c.demo);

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
    // Two rather than one: a single farm forced to carry every staple in the
    // county reads as implausible when the client scrolls the admin list.
    for (let i = 0; i < 2; i++) {
      producers.push({
        name: makeName(),
        contactName: makeContact(),
        phone: fakePhone(phoneSeq++),
        type: "GROWER",
        cityId: c.id,
        countyId: c.countyId,
      });
    }
  }

  // The live-demo producer: if DEMO_PHONE_NUMBER is set, plant a producer with
  // that real number in every demo city, stocking a broad catalog. Whatever the
  // client asks for on stage, this one matches and a real phone buzzes.
  // DEMO_PHONE_NUMBER may name several handsets, comma separated — typically the
  // presenter's phone and the client's, so both buzz in the room. Each gets its
  // own producer in each demo city, because one producer cannot have two phones
  // and a search has to match all of them at once.
  const demoPhones = configuredDemoPhones();
  const demoProducerNames = new Set<string>();
  if (demoPhones.length) {
    for (const city of demoCities) {
      const c = cityBySlug.get(city.slug)!;
      demoPhones.forEach((phone, index) => {
        // Numbered only when there is more than one, so the common case keeps
        // the name the demo script already says out loud.
        const name =
          demoPhones.length === 1
            ? `Ferma Model ${city.name}`
            : `Ferma Model ${city.name} ${index + 1}`;
        demoProducerNames.add(name);
        producers.push({
          name,
          contactName: "Demo Contact",
          phone,
          type: "DISTRIBUTOR", // carries both local and imported lines
          cityId: c.id,
          countyId: c.countyId,
        });
      });
    }
    console.log(
      `Demo producers will use ${demoPhones.length} real number(s): ${demoPhones.join(", ")}`,
    );
  } else {
    console.log("DEMO_PHONE_NUMBER not set — all SMS will go through the mock provider.");
  }

  // Every seeded number must be a number Twilio could actually dial. The demo
  // number is the one allowed exception, and `normalizeProducerPhone` is where
  // that exception lives — the admin form applies exactly the same rule.
  for (const p of producers) {
    const check = normalizeProducerPhone(p.phone, demoPhones);
    if (!check.valid || !check.isMobile) {
      throw new Error(`Seed produced an undialable number for ${p.name}: ${p.phone} — ${check.reason}`);
    }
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
      // Full coverage so the live-SMS producer matches ANY query the client
      // asks on stage. Sampling 22 of ~55 local products left it missing 60% of
      // them — the flagship "golden apples" demo among them — which is the exact
      // opposite of this producer's whole purpose.
      pool = [...localProducts, ...importedProducts];
    } else if (p.type === "DISTRIBUTOR") {
      pool = [...importedProducts, ...sample(localProducts, 4)];
    } else {
      // Weighted, not uniform. A mixed Romanian farm almost certainly has
      // potatoes and apples and almost certainly does not have blackberries;
      // sampling all 55 local products evenly gave apples an 8-listing national
      // footprint and left the flagship demo query matching nobody.
      pool = [
        ...staples.filter(() => rand() < 0.45),
        ...sample(specialties, Math.floor(between(2, 6))),
      ];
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

  // ------------------------------------------------------- coverage guarantee
  // Every county with producers must carry every staple, AVAILABLE.
  //
  // Weighting the draw is not enough on its own. A county with two growers
  // misses any given staple about 30% of the time, and a miss is not a
  // cosmetic gap — it is an empty result set in front of the client, which is
  // the one demo outcome there is no recovering from. This pass finds the
  // holes and fills them.
  const byCounty = new Map<number, typeof savedProducers>();
  for (const p of savedProducers) {
    const list = byCounty.get(p.countyId);
    if (list) list.push(p);
    else byCounty.set(p.countyId, [p]);
  }

  const listingAt = new Map(listings.map((l) => [`${l.producerId}:${l.productId}`, l]));
  const availableIn = new Set(
    listings.filter((l) => l.status === "AVAILABLE").map((l) => `${l.producerId}:${l.productId}`),
  );
  const countyHas = new Set<string>();
  for (const p of savedProducers) {
    for (const s of staples) {
      const dbProduct = productBySlug.get(s.slug);
      if (dbProduct && availableIn.has(`${p.id}:${dbProduct.id}`)) {
        countyHas.add(`${p.countyId}:${dbProduct.id}`);
      }
    }
  }

  let filled = 0;
  for (const [countyId, countyProducers] of byCounty) {
    const growers = countyProducers.filter((p) => p.type === "GROWER");
    const candidates = growers.length ? growers : countyProducers;

    for (const s of staples) {
      const dbProduct = productBySlug.get(s.slug);
      if (!dbProduct || countyHas.has(`${countyId}:${dbProduct.id}`)) continue;

      const producer = candidates[Math.floor(rand() * candidates.length)];
      const existing = listingAt.get(`${producer.id}:${dbProduct.id}`);
      if (existing) {
        // Present but marked out of stock — flip it rather than duplicate.
        existing.status = "AVAILABLE";
      } else {
        const [lo, hi] = priceBySlug.get(s.slug)!;
        const listing = {
          producerId: producer.id,
          productId: dbProduct.id,
          pricePerKg: round2(between(lo, hi)),
          stockKg: Math.round(between(50, 4000)),
          status: "AVAILABLE" as const,
        };
        listings.push(listing);
        listingAt.set(`${producer.id}:${dbProduct.id}`, listing);
      }
      countyHas.add(`${countyId}:${dbProduct.id}`);
      filled++;
    }
  }
  console.log(`Coverage pass filled ${filled} staple gaps across ${byCounty.size} counties.`);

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
