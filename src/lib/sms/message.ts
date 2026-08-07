// The SMS body.
//
// This is the only thing the farmer ever sees, and they see it on a lock screen
// while doing something else. So: who wants what, where, and the number to call.
// Nothing else earns its place.
//
// There is no reply link by design. A tokenised "do you have stock?" link would
// give us conversion data, and it was proposed and rejected — the client wants
// the farmer picking up a phone, not tapping a web form. The buyer's number is
// therefore in the body, and it is the reason the confirmation screen makes the
// buyer verify it before anything sends.
//
// Length matters: a GSM-7 message is 160 characters, and anything past that
// bills as two. Anything with a Romanian diacritic falls back to UCS-2 and bills
// at 70 characters per segment, which is why place names are written plainly.

import { formatQuantity } from "../units.ts";
import { whatsappLink } from "../phone.ts";

export type MessageInput = {
  productName: string;
  variety?: string | null;
  quantity?: number | null;
  unit?: string | null;
  placeName: string;
  buyerPhone: string;
  buyerName?: string | null;
  notes?: string | null;
  includeWhatsapp?: boolean;
};

/** Strip diacritics so the message bills as GSM-7 rather than UCS-2. */
function gsmSafe(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-̧̦ͯ]/g, "")
    .normalize("NFC");
}

export function composeSms(input: MessageInput): string {
  // Product names are capitalised in the catalog ("Apples") because that is how
  // they are shown in the UI; mid-sentence in an SMS they should not be.
  const produce = input.productName.toLowerCase();

  const what = [
    input.quantity != null ? formatQuantity(input.quantity, input.unit) : null,
    input.variety ? `${input.variety} ${produce}` : produce,
  ]
    .filter(Boolean)
    .join(" ");

  // With a name, the farmer sees who is asking. Without one, "Buyer wants"
  // still reads as a sentence — "Ion Popescu buyer wants" does not.
  const who = input.buyerName ? input.buyerName : "Buyer";

  const lines = [`ECOU: ${who} wants ${what} near ${input.placeName}.`, `Call ${input.buyerPhone}`];

  if (input.includeWhatsapp) {
    const link = whatsappLink(input.buyerPhone);
    if (link) lines.push(`or WhatsApp ${link}`);
  }

  if (input.notes) lines.push(`Note: ${input.notes}`);

  return gsmSafe(lines.join(" "));
}

/**
 * Segment count at the price the carrier actually charges. Shown in admin so a
 * demo does not quietly burn three segments per farmer.
 */
export function segmentCount(body: string): { segments: number; encoding: "GSM-7" | "UCS-2" } {
  const isUnicode = /[^\x00-\x7F]/.test(body);
  const size = isUnicode ? 70 : 160;
  const multi = isUnicode ? 67 : 153;
  const segments = body.length <= size ? 1 : Math.ceil(body.length / multi);
  return { segments, encoding: isUnicode ? "UCS-2" : "GSM-7" };
}
