// The BuyerRequest lifecycle.
//
// Everything the routes do to a request lives here, for one reason: a request
// moves through VOICE_RECEIVED → STRUCTURED → NEEDS_INFO → VALIDATED →
// DISPATCHED, and a state machine spread across four route files stops being a
// state machine. Routes parse input and return JSON; the transitions are here.
//
// Both the raw and the resolved form of every field is persisted. When a demo
// goes wrong the first question is always "what did it actually hear?", and
// rawExtraction plus transcript answer it without a re-run.

import { prisma } from "./prisma.ts";
import type { Catalog } from "./catalog.ts";
import { productName } from "./product-label.ts";
import type { ExtractionFields } from "./extract.ts";
import { resolveQuantity, formatQuantity } from "./units.ts";
import { blockingFields, isDispatchable } from "./validation.ts";
import { normalizePhone, type RegionCode } from "./phone.ts";
import { isLocale, type Locale } from "./i18n/index.ts";
import type { Prisma, RequestStatus } from "@prisma/client";

/** How many times we will ask a follow-up question before giving up and
 *  showing the form. Past two the buyer feels interrogated. */
export const MAX_FOLLOW_UPS = 2;

/**
 * Later extraction wins per field, but only where it actually said something.
 *
 * The follow-up prompt already carries the established values, so the model
 * usually returns them intact — but "usually" is not good enough when the cost
 * of a dropped field is re-asking a question the buyer already answered.
 */
export function mergeFields(
  prior: Partial<ExtractionFields>,
  next: Partial<ExtractionFields>,
): Partial<ExtractionFields> {
  const pick = <K extends keyof ExtractionFields>(key: K) =>
    (next[key] ?? prior[key] ?? null) as ExtractionFields[K];

  return {
    transcript: [prior.transcript, next.transcript].filter(Boolean).join(" ").trim(),
    // The latest round wins: a buyer who answered the first question in English
    // and the second in Romanian should be spoken to in Romanian from here.
    language: next.language ?? prior.language ?? "en",
    productId: pick("productId"),
    rawProductText: pick("rawProductText"),
    quantity: pick("quantity"),
    unit: pick("unit"),
    cityId: pick("cityId"),
    countyId: pick("countyId"),
    rawLocationText: pick("rawLocationText"),
    buyerPhone: pick("buyerPhone"),
    buyerName: pick("buyerName"),
    variety: pick("variety"),
    notes: pick("notes"),
    confidence: next.confidence ?? prior.confidence ?? 0,
  };
}

function statusFor(fields: Partial<ExtractionFields>, followUpsLeft: boolean): RequestStatus {
  if (blockingFields(fields).length > 0) return followUpsLeft ? "NEEDS_INFO" : "STRUCTURED";
  return isDispatchable(fields) ? "VALIDATED" : "STRUCTURED";
}

function toColumns(fields: Partial<ExtractionFields>): Prisma.BuyerRequestUpdateInput {
  const { quantityKg } = resolveQuantity(fields.quantity, fields.unit);
  return {
    transcript: fields.transcript ?? null,
    language: fields.language ?? "en",
    productId: fields.productId ?? null,
    rawProductText: fields.rawProductText ?? null,
    quantity: fields.quantity ?? null,
    unit: fields.unit ?? null,
    // Never from the model — see src/lib/units.ts.
    quantityKg,
    cityId: fields.cityId ?? null,
    countyId: fields.countyId ?? null,
    rawLocationText: fields.rawLocationText ?? null,
    buyerPhone: fields.buyerPhone ?? null,
    buyerName: fields.buyerName ?? null,
    variety: fields.variety ?? null,
    notes: fields.notes ?? null,
    confidence: fields.confidence ?? null,
  } as Prisma.BuyerRequestUpdateInput;
}

export async function createRequest(
  fields: Partial<ExtractionFields>,
  raw: unknown,
  sessionId: string | null,
) {
  return prisma.buyerRequest.create({
    data: {
      ...(toColumns(fields) as Prisma.BuyerRequestCreateInput),
      rawExtraction: raw as Prisma.InputJsonValue,
      sessionId,
      status: statusFor(fields, true),
    },
  });
}

export async function updateRequest(
  id: string,
  fields: Partial<ExtractionFields>,
  raw: unknown,
  followUpCount: number,
) {
  return prisma.buyerRequest.update({
    where: { id },
    data: {
      ...toColumns(fields),
      rawExtraction: raw as Prisma.InputJsonValue,
      followUpCount,
      status: statusFor(fields, followUpCount < MAX_FOLLOW_UPS),
    },
  });
}

/** Read a request back as extraction fields, for merging the next round onto. */
export function fieldsFromRequest(r: {
  transcript: string | null;
  language?: string | null;
  productId: number | null;
  rawProductText: string | null;
  quantity: number | null;
  unit: string | null;
  cityId: number | null;
  countyId: number | null;
  rawLocationText: string | null;
  buyerPhone: string | null;
  buyerName: string | null;
  variety: string | null;
  notes: string | null;
  confidence: number | null;
}): Partial<ExtractionFields> {
  return {
    transcript: r.transcript ?? "",
    language: isLocale(r.language) ? r.language : "en",
    productId: r.productId,
    rawProductText: r.rawProductText,
    quantity: r.quantity,
    unit: r.unit,
    cityId: r.cityId,
    countyId: r.countyId,
    rawLocationText: r.rawLocationText,
    buyerPhone: r.buyerPhone,
    buyerName: r.buyerName,
    variety: r.variety,
    notes: r.notes,
    confidence: r.confidence ?? 0,
  };
}

/**
 * The request as the confirmation screen needs it: resolved names alongside
 * ids, so the form can render without a second round trip.
 */
export function toClientView(
  fields: Partial<ExtractionFields>,
  catalog: Catalog,
  buyerRegion: Exclude<RegionCode, "INTL"> = "RO",
  locale: Locale = "en",
) {
  const product = fields.productId != null ? catalog.productById.get(fields.productId) : null;
  const city = fields.cityId != null ? catalog.cityById.get(fields.cityId) : null;
  const county = fields.countyId != null ? catalog.countyById.get(fields.countyId) : null;
  const resolution = resolveQuantity(fields.quantity, fields.unit);
  const phone = normalizePhone(fields.buyerPhone, buyerRegion);

  return {
    transcript: fields.transcript ?? "",
    language: fields.language ?? locale,
    productId: fields.productId ?? null,
    productName: product ? productName(product, locale) : null,
    rawProductText: fields.rawProductText ?? null,
    quantity: fields.quantity ?? null,
    unit: resolution.canonicalUnit,
    quantityKg: resolution.quantityKg,
    quantityApproximate: resolution.approximate,
    quantityText: formatQuantity(fields.quantity, fields.unit),
    cityId: fields.cityId ?? null,
    cityName: city?.name ?? null,
    countyId: fields.countyId ?? null,
    countyName: county?.name ?? city?.countyName ?? null,
    rawLocationText: fields.rawLocationText ?? null,
    buyerPhone: fields.buyerPhone ?? null,
    buyerPhoneE164: phone.e164,
    buyerPhoneValid: phone.valid && phone.isMobile,
    buyerPhoneReason: phone.reason ?? null,
    buyerName: fields.buyerName ?? null,
    variety: fields.variety ?? null,
    notes: fields.notes ?? null,
    confidence: fields.confidence ?? 0,
    missing: blockingFields(fields),
    dispatchable: isDispatchable(fields),
  };
}
