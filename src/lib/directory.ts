// The public catalogue, as data.
//
// SRS section 3, step 1 offers the buyer two doors: "browse text catalog OR
// record a voice message". This is the first door. It answers the questions a
// buyer actually has before they commit to being texted back — who has this,
// where, roughly what does it cost — without exposing the one thing the platform
// owns, which is the producers' phone numbers.
//
// One query, aggregated in memory, rather than a groupBy per statistic. The
// whole listing table is on the order of a couple of thousand rows and every
// card needs four different aggregates over it (count, price range, county
// spread, grower/distributor split); four round trips to compute what one pass
// over the rows gives is the wrong trade at this size. The comment is here so
// that when it stops being the right trade, the reason is visible.

import { prisma } from "./prisma.ts";
import { foldForSearch as fold } from "./slug.ts";

export type ProductSummary = {
  id: number;
  name: string;
  nameRo: string;
  slug: string;
  category: string;
  aliases: string[];
  imported: boolean;
  seasonMonths: number[];
  producerCount: number;
  growerCount: number;
  distributorCount: number;
  countyCount: number;
  minPrice: number | null;
  maxPrice: number | null;
};

type Aggregate = {
  producers: number;
  growers: number;
  distributors: number;
  counties: Set<number>;
  min: number;
  max: number;
};

/** Only listings a buyer could actually be matched against are counted. */
const VISIBLE = {
  status: "AVAILABLE",
  producer: { isActive: true },
} as const;

export async function getDirectory(opts: { countyId?: number | null } = {}): Promise<ProductSummary[]> {
  const countyId = opts.countyId ?? null;

  const [products, listings] = await Promise.all([
    prisma.product.findMany({ orderBy: { name: "asc" } }),
    prisma.producerListing.findMany({
      where: {
        ...VISIBLE,
        producer: { isActive: true, ...(countyId != null ? { countyId } : {}) },
      },
      select: {
        productId: true,
        pricePerKg: true,
        producer: { select: { id: true, type: true, countyId: true } },
      },
    }),
  ]);

  const byProduct = new Map<number, Aggregate>();
  for (const listing of listings) {
    let agg = byProduct.get(listing.productId);
    if (!agg) {
      agg = {
        producers: 0,
        growers: 0,
        distributors: 0,
        counties: new Set(),
        min: Infinity,
        max: -Infinity,
      };
      byProduct.set(listing.productId, agg);
    }
    agg.producers += 1;
    if (listing.producer.type === "DISTRIBUTOR") agg.distributors += 1;
    else agg.growers += 1;
    agg.counties.add(listing.producer.countyId);
    agg.min = Math.min(agg.min, listing.pricePerKg);
    agg.max = Math.max(agg.max, listing.pricePerKg);
  }

  return products.map((p) => {
    const agg = byProduct.get(p.id);
    return {
      id: p.id,
      name: p.name,
      nameRo: p.nameRo,
      slug: p.slug,
      category: p.category,
      aliases: p.aliases,
      imported: p.imported,
      seasonMonths: p.seasonMonths,
      producerCount: agg?.producers ?? 0,
      growerCount: agg?.growers ?? 0,
      distributorCount: agg?.distributors ?? 0,
      countyCount: agg?.counties.size ?? 0,
      minPrice: agg && Number.isFinite(agg.min) ? agg.min : null,
      maxPrice: agg && Number.isFinite(agg.max) ? agg.max : null,
    };
  });
}

export type DirectoryProducer = {
  id: number;
  name: string;
  contactName: string | null;
  type: string;
  cityName: string;
  countyName: string;
  countyId: number;
  pricePerKg: number;
  // No phone. The buyer never receives one — see the note on toBuyerView in
  // src/lib/matching.ts. Being absent from the type is the enforcement.
};

export type ProductDetail = {
  product: {
    id: number;
    name: string;
    nameRo: string;
    slug: string;
    category: string;
    aliases: string[];
    imported: boolean;
    seasonMonths: number[];
  };
  producers: DirectoryProducer[];
  /** Counties with at least one producer for this product, for the filter. */
  counties: { id: number; name: string; count: number }[];
};

export async function getProductDetail(
  slug: string,
  opts: { countyId?: number | null } = {},
): Promise<ProductDetail | null> {
  const product = await prisma.product.findUnique({ where: { slug } });
  if (!product) return null;

  const listings = await prisma.producerListing.findMany({
    where: { ...VISIBLE, productId: product.id },
    include: { producer: { include: { city: true, county: true } } },
    orderBy: { pricePerKg: "asc" },
  });

  // The county list is built from every listing, not the filtered ones — a
  // filter that hides its own other options is a dead end.
  const counties = new Map<number, { id: number; name: string; count: number }>();
  for (const listing of listings) {
    const county = listing.producer.county;
    const entry = counties.get(county.id) ?? { id: county.id, name: county.name, count: 0 };
    entry.count += 1;
    counties.set(county.id, entry);
  }

  const countyId = opts.countyId ?? null;
  const producers = listings
    .filter((l) => countyId == null || l.producer.countyId === countyId)
    .map((l) => ({
      id: l.producer.id,
      name: l.producer.name,
      contactName: l.producer.contactName,
      type: l.producer.type,
      cityName: l.producer.city.name,
      countyName: l.producer.county.name,
      countyId: l.producer.countyId,
      pricePerKg: l.pricePerKg,
    }));

  return {
    product: {
      id: product.id,
      name: product.name,
      nameRo: product.nameRo,
      slug: product.slug,
      category: product.category,
      aliases: product.aliases,
      imported: product.imported,
      seasonMonths: product.seasonMonths,
    },
    producers,
    counties: [...counties.values()].sort((a, b) =>
      new Intl.Collator("ro").compare(a.name, b.name),
    ),
  };
}

export type ProducerDetail = {
  id: number;
  name: string;
  contactName: string | null;
  type: string;
  cityName: string;
  countyName: string;
  countyId: number;
  listings: {
    productId: number;
    name: string;
    nameRo: string;
    slug: string;
    category: string;
    imported: boolean;
    seasonMonths: number[];
    pricePerKg: number;
  }[];
  // Still no phone. A buyer reaches this page from the review screen, where the
  // whole point is that they are about to have this producer texted *for* them.
};

/**
 * One producer and everything they sell.
 *
 * Reached from the review screen ("who exactly am I about to text?") and from
 * the product pages. Inactive producers and unavailable listings are invisible
 * here for the same reason they are invisible to matching: a buyer should not
 * read a price they can never be connected to.
 */
export async function getProducerDetail(id: number): Promise<ProducerDetail | null> {
  const producer = await prisma.producer.findFirst({
    where: { id, isActive: true },
    include: {
      city: true,
      county: true,
      listings: {
        where: { status: "AVAILABLE" },
        include: { product: true },
        orderBy: { pricePerKg: "asc" },
      },
    },
  });
  if (!producer) return null;

  return {
    id: producer.id,
    name: producer.name,
    contactName: producer.contactName,
    type: producer.type,
    cityName: producer.city.name,
    countyName: producer.county.name,
    countyId: producer.countyId,
    listings: producer.listings.map((l) => ({
      productId: l.productId,
      name: l.product.name,
      nameRo: l.product.nameRo,
      slug: l.product.slug,
      category: l.product.category,
      imported: l.product.imported,
      seasonMonths: l.product.seasonMonths,
      pricePerKg: l.pricePerKg,
    })),
  };
}

// Re-exported so the pages that filter lists have one import, not two.
export { foldForSearch } from "./slug.ts";

/**
 * Free-text filter over a product's names and spoken variants.
 *
 * This is the only place in the codebase that does string matching on produce
 * names, and it is a browse convenience — the voice path resolves ids through
 * the model against the catalogue and never comes near it.
 */
export function matchesSearch(product: ProductSummary, query: string): boolean {
  const needle = fold(query);
  if (!needle) return true;

  const haystack = [product.name, product.nameRo, product.slug, ...product.aliases];
  return haystack.some((value) => fold(value).includes(needle));
}
