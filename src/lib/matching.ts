// Finding producers for a request.
//
// The SRS asked for PostGIS radius search. No data source gives us producer
// coordinates at POC stage, so distance is modelled as the county adjacency
// graph instead: the buyer's county first, then the counties that touch it.
// That gives the same "nearby, widening" behaviour with no geocoding, and it is
// the one piece designed to be swapped once producers have real lat/lon.
//
// What this deliberately does NOT filter on:
//
//  - Quantity. A farmer with 40 kg is still worth telling about a 200 kg
//    request; they will say so on the phone. Filtering on stock is the fastest
//    way to demo an empty screen.
//  - Season. Product.seasonMonths is advisory and shown as a warning, never a
//    WHERE clause. Distributors hold stock out of season.

import { prisma } from "./prisma.ts";
import type { Catalog } from "./catalog.ts";

export type MatchTier = "same-county" | "adjacent-county";

export type ProducerMatch = {
  producerId: number;
  name: string;
  contactName: string | null;
  /** Never leaves the server for a buyer response — dispatch only. */
  phone: string;
  type: string;
  cityName: string;
  countyName: string;
  pricePerKg: number;
  tier: MatchTier;
};

export type MatchResult = {
  matches: ProducerMatch[];
  /** How far we had to widen to find anyone. */
  widened: boolean;
  /** Advisory only — set when the request is out of the product's season. */
  outOfSeason: boolean;
};

async function adjacentCountyIds(countyId: number): Promise<number[]> {
  const rows = await prisma.countyAdjacency.findMany({
    where: { countyId },
    select: { adjacentId: true },
  });
  return rows.map((r) => r.adjacentId);
}

async function producersIn(
  countyIds: number[],
  productId: number,
  tier: MatchTier,
): Promise<ProducerMatch[]> {
  if (!countyIds.length) return [];

  const listings = await prisma.producerListing.findMany({
    where: {
      productId,
      status: "AVAILABLE",
      producer: { isActive: true, countyId: { in: countyIds } },
    },
    include: { producer: { include: { city: true, county: true } } },
    orderBy: { pricePerKg: "asc" },
  });

  return listings.map((l) => ({
    producerId: l.producer.id,
    name: l.producer.name,
    contactName: l.producer.contactName,
    phone: l.producer.phone,
    type: l.producer.type,
    cityName: l.producer.city.name,
    countyName: l.producer.county.name,
    pricePerKg: l.pricePerKg,
    tier,
  }));
}

/**
 * Match producers for a product near a county.
 *
 * Widening is all-or-nothing on purpose: if the buyer's own county has anyone at
 * all, neighbours are not mixed in. A buyer in Timiș would rather see three
 * local farms than three local plus eleven from two counties over.
 */
export async function findProducers(
  productId: number,
  countyId: number,
  catalog: Catalog,
  opts: { cityId?: number | null; limit?: number; month?: number } = {},
): Promise<MatchResult> {
  const limit = opts.limit ?? 25;

  let matches = await producersIn([countyId], productId, "same-county");
  let widened = false;

  if (!matches.length) {
    const neighbours = await adjacentCountyIds(countyId);
    matches = await producersIn(neighbours, productId, "adjacent-county");
    widened = matches.length > 0;
  }

  // Within the buyer's own county, someone in their actual city is the most
  // useful result, so surface those first; price breaks the remaining ties.
  if (opts.cityId != null) {
    const cityName = catalog.cityById.get(opts.cityId)?.name;
    if (cityName) {
      matches.sort((a, b) => {
        const aLocal = a.cityName === cityName ? 0 : 1;
        const bLocal = b.cityName === cityName ? 0 : 1;
        return aLocal - bLocal || a.pricePerKg - b.pricePerKg;
      });
    }
  }

  const product = catalog.productById.get(productId);
  const month = opts.month ?? new Date().getMonth() + 1;
  const outOfSeason = Boolean(
    product && product.seasonMonths.length > 0 && !product.seasonMonths.includes(month),
  );

  return { matches: matches.slice(0, limit), widened, outOfSeason };
}

/**
 * What the buyer is allowed to see. Phone numbers are the platform's entire
 * asset — the buyer gets names, places and prices, and the farmer gets the
 * buyer's number so the call goes in the direction we can justify.
 */
export function toBuyerView(m: ProducerMatch) {
  return {
    // The id is safe to hand over and the phone is not: it addresses a public
    // page that carries names, places and prices only. Without it the review
    // screen can list who will be texted but cannot link to any of them.
    producerId: m.producerId,
    name: m.name,
    cityName: m.cityName,
    countyName: m.countyName,
    pricePerKg: m.pricePerKg,
    type: m.type,
    tier: m.tier,
  };
}
