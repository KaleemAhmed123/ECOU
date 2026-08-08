// A request that was never spoken.
//
// The buyer came in through the catalogue, clicked "request this", and has a
// product and maybe a county already. There is no audio, no transcript and no
// model call — but the confirmation screen and /api/dispatch both key off a
// BuyerRequest row, so one has to exist before they can be shown the form.
//
// Everything here is re-validated at dispatch anyway. This route is allowed to
// be permissive precisely because it is not the route that spends money: the
// worst a bogus payload achieves is an orphan row with a null product.

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCatalog } from "@/lib/catalog";
import { createRequest, toClientView } from "@/lib/requests";
import { configuredBuyerRegion } from "@/lib/phone";
import { getDictionary } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";

const Body = z.object({
  productId: z.number().int().nullable().optional(),
  cityId: z.number().int().nullable().optional(),
  countyId: z.number().int().nullable().optional(),
  sessionId: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  const locale = await getLocale();
  const d = getDictionary(locale);

  let parsed;
  try {
    parsed = Body.safeParse(await request.json());
  } catch {
    return NextResponse.json({ error: d.errors.expectedJson }, { status: 400 });
  }
  if (!parsed.success) {
    return NextResponse.json({ error: d.errors.malformed }, { status: 400 });
  }

  const { productId, cityId, countyId, sessionId } = parsed.data;

  try {
    const catalog = await getCatalog();

    // Same rule as everywhere else: unknown ids become null rather than errors,
    // and a city always wins over a county it contradicts.
    const product =
      productId != null && catalog.productById.has(productId) ? productId : null;
    const city = cityId != null ? catalog.cityById.get(cityId) ?? null : null;
    const county = city
      ? city.countyId
      : countyId != null && catalog.countyById.has(countyId)
        ? countyId
        : null;

    const fields = {
      transcript: "",
      language: locale,
      productId: product,
      cityId: city?.id ?? null,
      countyId: county,
      // A typed request has no spoken confidence to report. Zero is honest;
      // 1.0 would claim the model was certain about something it never saw.
      confidence: 0,
    };

    const saved = await createRequest(fields, null, sessionId ?? null);

    return NextResponse.json({
      requestId: saved.id,
      request: toClientView(fields, catalog, configuredBuyerRegion(), locale),
    });
  } catch (err) {
    console.error("[api/request]", err);
    return NextResponse.json({ error: d.errors.readingFailed }, { status: 500 });
  }
}
