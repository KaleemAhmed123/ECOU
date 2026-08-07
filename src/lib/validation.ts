// What is still missing, and what to say out loud about it.
//
// The buyer is a non-technical person holding a phone, so a gap in the request
// becomes a spoken question rather than a red asterisk. Two rules shape this:
//
//  - Only product and location block a dispatch. Quantity is worth asking for
//    because the farmer wants it, but a request without it still sends: quantity
//    is SMS payload, never a search filter, so a missing one costs detail and
//    not matches.
//  - The phone number is never asked for by voice. Spoken digits are the single
//    worst thing STT does, and a wrong digit fails silently — the SMS sends, the
//    farmer calls, nobody answers. It is typed on the confirmation screen.

import type { Catalog } from "./catalog.ts";
import type { ExtractionFields } from "./extract.ts";

export type MissingField = "product" | "location" | "quantity" | "phone";

/** Fields with no answer yet, most important first. */
export function missingFields(fields: Partial<ExtractionFields>): MissingField[] {
  const missing: MissingField[] = [];
  if (fields.productId == null) missing.push("product");
  if (fields.cityId == null && fields.countyId == null) missing.push("location");
  if (fields.quantity == null) missing.push("quantity");
  if (!fields.buyerPhone) missing.push("phone");
  return missing;
}

/** Only these stop a request from being dispatched. */
export function blockingFields(fields: Partial<ExtractionFields>): MissingField[] {
  return missingFields(fields).filter((f) => f === "product" || f === "location");
}

export function isDispatchable(fields: Partial<ExtractionFields>): boolean {
  return blockingFields(fields).length === 0 && Boolean(fields.buyerPhone);
}

/** Fields worth spending a voice round on — phone is excluded by design. */
const VOICE_ASKABLE: MissingField[] = ["product", "location", "quantity"];

/**
 * The next question to speak, or null when there is nothing worth asking.
 *
 * One question at a time. Asking "what, how much and where?" in a single breath
 * reliably gets one of the three answered and the buyer talking over the TTS.
 */
export function nextQuestion(
  fields: Partial<ExtractionFields>,
  catalog: Catalog,
): { field: MissingField; question: string } | null {
  const missing = missingFields(fields).filter((f) => VOICE_ASKABLE.includes(f));
  const field = missing[0];
  if (!field) return null;

  switch (field) {
    case "product": {
      // Echoing what they said makes a failed match feel like a conversation
      // rather than the machine ignoring them.
      const heard = fields.rawProductText;
      return {
        field,
        question: heard
          ? `Sorry, I could not find ${heard} in our catalogue. Which produce are you looking for?`
          : "What produce are you looking for?",
      };
    }
    case "location":
      return {
        field,
        question: "Which city or county should I search in?",
      };
    case "quantity": {
      // "How much tomatoes" — product names are plural, so "how much" is wrong
      // and it is said out loud. "How many kilos of" is grammatical for every
      // product in the catalog and nudges toward a unit; a buyer who wants
      // crates still says crates, and the model takes the unit as spoken.
      const product = fields.productId != null ? catalog.productById.get(fields.productId) : null;
      return {
        field,
        question: product
          ? `How many kilos of ${product.name.toLowerCase()} do you need?`
          : "How much do you need?",
      };
    }
    default:
      return null;
  }
}

/**
 * Spoken confirmation once everything is in hand. Read aloud while the buyer
 * looks at the confirmation form, so they hear and see the same thing.
 */
export function summarySentence(
  fields: Partial<ExtractionFields>,
  catalog: Catalog,
  quantityText: string,
): string {
  const product = fields.productId != null ? catalog.productById.get(fields.productId) : null;
  const city = fields.cityId != null ? catalog.cityById.get(fields.cityId) : null;
  const county = fields.countyId != null ? catalog.countyById.get(fields.countyId) : null;
  const place = city ? city.name : county ? `${county.name} county` : "your area";

  const what = product
    ? `${quantityText} of ${product.name.toLowerCase()}`
    : quantityText;

  return `Looking for ${what} near ${place}. Check the details and send when you are ready.`;
}
