// Who would receive this, before anything is sent.
//
// The confirmation screen calls this every time the buyer changes the product
// or the place, so the match count moves while they edit. That matters more
// than it sounds: SMS is irreversible and costs money, and "this will text 14
// farmers" is the sentence that makes someone check the details first.
//
// Phone numbers are stripped here — toBuyerView decides what a buyer sees.

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCatalog } from "@/lib/catalog";
import { findProducers, toBuyerView } from "@/lib/matching";
import { getDictionary } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";

const Body = z.object({
  productId: z.number().int().nullable(),
  cityId: z.number().int().nullable().optional(),
  countyId: z.number().int().nullable().optional(),
});

export async function POST(request: Request) {
  const d = getDictionary(await getLocale());

  let parsed;
  try {
    parsed = Body.safeParse(await request.json());
  } catch {
    return NextResponse.json({ error: d.errors.expectedJson }, { status: 400 });
  }
  if (!parsed.success) {
    return NextResponse.json({ error: d.errors.malformed }, { status: 400 });
  }

  const { productId, cityId, countyId } = parsed.data;

  try {
    const catalog = await getCatalog();

    // A city is the more specific signal and always implies its county.
    const city = cityId != null ? catalog.cityById.get(cityId) : null;
    const area = city?.countyId ?? (countyId != null && catalog.countyById.has(countyId) ? countyId : null);

    if (productId == null || !catalog.productById.has(productId) || area == null) {
      return NextResponse.json({ matches: [], count: 0, widened: false, outOfSeason: false });
    }

    const result = await findProducers(productId, area, catalog, { cityId: city?.id ?? null });

    return NextResponse.json({
      matches: result.matches.map(toBuyerView),
      count: result.matches.length,
      widened: result.widened,
      outOfSeason: result.outOfSeason,
    });
  } catch (err) {
    console.error("[api/preview]", err);
    return NextResponse.json({ error: d.errors.searchFailed }, { status: 500 });
  }
}
