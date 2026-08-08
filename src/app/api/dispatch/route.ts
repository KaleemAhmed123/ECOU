// The irreversible one.
//
// Everything before this point is recoverable — a bad transcript gets
// re-recorded, a wrong product gets corrected in a dropdown. Past here, real
// messages have gone to real phones and there is no unsend. So this route
// re-validates every field the client sends rather than trusting the confirmed
// payload, re-runs the match server-side rather than accepting a producer list
// from the browser, and checks the caps before touching a provider.
//
// The SRS wanted dispatch to be automatic, straight from transcription. That
// was the one client decision worth arguing for: machine transcription must
// never send unreviewed. See docs/DEVIATIONS.md #8.

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCatalog, productNameLower } from "@/lib/catalog";
import { prisma } from "@/lib/prisma";
import { findProducers, toBuyerView } from "@/lib/matching";
import { normalizePhone, configuredBuyerRegion } from "@/lib/phone";
import { resolveQuantity } from "@/lib/units";
import { checkCaps, composeSms, dispatch, smsLocale } from "@/lib/sms";
import { productName } from "@/lib/product-label";
import { isChallengeEnabled, verifyChallenge } from "@/lib/challenge";
import { checkDispatchRate, clientIp } from "@/lib/rate-limit";
import { fmt, getDictionary } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";

const Body = z.object({
  requestId: z.string().min(1),
  productId: z.number().int(),
  cityId: z.number().int().nullable().optional(),
  countyId: z.number().int().nullable().optional(),
  quantity: z.number().positive().nullable().optional(),
  unit: z.string().nullable().optional(),
  variety: z.string().max(60).nullable().optional(),
  notes: z.string().max(120).nullable().optional(),
  buyerName: z.string().max(60).nullable().optional(),
  buyerPhone: z.string().min(1),
  sessionId: z.string().nullable().optional(),
  challengeToken: z.string().nullable().optional(),
  challengeAnswer: z.string().max(8).nullable().optional(),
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
    return NextResponse.json(
      { error: d.errors.malformed, issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const body = parsed.data;

  try {
    const catalog = await getCatalog();

    const product = catalog.productById.get(body.productId);
    if (!product) {
      return NextResponse.json({ error: d.errors.unknownProduct }, { status: 400 });
    }

    const city = body.cityId != null ? catalog.cityById.get(body.cityId) ?? null : null;
    const county =
      city != null
        ? catalog.countyById.get(city.countyId) ?? null
        : body.countyId != null
          ? catalog.countyById.get(body.countyId) ?? null
          : null;

    if (!county) {
      return NextResponse.json({ error: d.errors.noPlace }, { status: 400 });
    }

    // The buyer's number is the entire point of the message. A landline or a
    // wrong-length number would send farmers to a dead end.
    const phone = normalizePhone(body.buyerPhone, configuredBuyerRegion());
    if (!phone.valid || !phone.isMobile) {
      return NextResponse.json(
        { error: phone.reason ?? d.errors.badPhone },
        { status: 400 },
      );
    }

    const existing = await prisma.buyerRequest.findUnique({ where: { id: body.requestId } });
    if (!existing) {
      return NextResponse.json({ error: d.errors.requestExpired }, { status: 404 });
    }
    if (existing.status === "DISPATCHED") {
      // Double-submit, or a refresh. Never send the same request twice.
      return NextResponse.json(
        { error: d.errors.alreadySent, alreadySent: true },
        { status: 409 },
      );
    }

    // The challenge is checked before the search rather than after: a bot
    // should not be able to use this endpoint as a free producer-lookup API.
    //
    // Skipped entirely while ENABLE_CAPTCHA is off — and skipped *here*, on the
    // server, not merely hidden on the client. A gate that the browser can
    // decline to render is not a gate.
    if (isChallengeEnabled()) {
      const challenge = verifyChallenge(body.challengeToken, body.challengeAnswer);
      if (!challenge.ok) {
        return NextResponse.json(
          {
            error:
              challenge.reason === "expired" ? d.errors.captchaExpired : d.errors.captchaFailed,
            challengeFailed: true,
          },
          { status: 400 },
        );
      }
    }

    // Counted only now, so a mistyped phone number or a failed sum does not
    // burn one of the buyer's three attempts for the hour.
    const rate = checkDispatchRate(clientIp(request));
    if (!rate.allowed) {
      return NextResponse.json(
        { error: d.errors.rateLimited },
        { status: 429, headers: { "retry-after": String(rate.retryAfterSeconds) } },
      );
    }

    const result = await findProducers(body.productId, county.id, catalog, {
      cityId: city?.id ?? null,
    });

    if (!result.matches.length) {
      await prisma.buyerRequest.update({
        where: { id: body.requestId },
        data: { status: "NO_MATCH", matchedCount: 0 },
      });
      return NextResponse.json({
        sent: 0,
        matched: 0,
        matches: [],
        message: fmt(
          d.errors.noProducers,
          { product: productNameLower(product, locale), county: county.name },
          locale,
        ),
      });
    }

    const caps = await checkCaps(body.sessionId ?? existing.sessionId, result.matches.length);
    if (!caps.allowed) {
      return NextResponse.json({ error: caps.reason }, { status: 429 });
    }

    const { quantityKg } = resolveQuantity(body.quantity, body.unit);

    // The farmer's language, not the buyer's — the recipient is a Romanian
    // farm regardless of which language the request was made in.
    const forFarmer = smsLocale();

    const smsBody = composeSms({
      locale: forFarmer,
      productName: productName(product, forFarmer),
      variety: body.variety,
      quantity: body.quantity,
      unit: body.unit,
      placeName: city?.name ?? county.name,
      buyerPhone: phone.e164!,
      buyerName: body.buyerName,
      notes: body.notes,
    });

    // Persist the confirmed values before sending. If dispatch dies halfway, the
    // record still shows what was agreed and SmsLog shows how far it got.
    await prisma.buyerRequest.update({
      where: { id: body.requestId },
      data: {
        productId: product.id,
        cityId: city?.id ?? null,
        countyId: county.id,
        quantity: body.quantity ?? null,
        unit: body.unit ?? null,
        quantityKg,
        variety: body.variety ?? null,
        notes: body.notes ?? null,
        buyerPhone: phone.e164,
        buyerName: body.buyerName ?? null,
        status: "CONFIRMED",
        matchedCount: result.matches.length,
      },
    });

    const outcome = await dispatch(
      body.requestId,
      result.matches.map((m) => ({ producerId: m.producerId, phone: m.phone })),
      smsBody,
    );

    await prisma.buyerRequest.update({
      where: { id: body.requestId },
      data: { status: outcome.sent > 0 ? "DISPATCHED" : "FAILED" },
    });

    return NextResponse.json({
      sent: outcome.sent,
      failed: outcome.failed,
      matched: result.matches.length,
      matches: result.matches.map(toBuyerView),
      widened: result.widened,
      outOfSeason: result.outOfSeason,
      smsPreview: smsBody,
    });
  } catch (err) {
    console.error("[api/dispatch]", err);
    return NextResponse.json({ error: d.errors.dispatchFailed }, { status: 500 });
  }
}
