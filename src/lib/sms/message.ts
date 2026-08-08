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
// at 70 characters per segment, which is why the whole body is stripped to
// plain ASCII on the way out — "langa Craiova" costs one segment, "lângă
// Craiova" costs three.
//
// Language: the recipient is a Romanian farm, always. The buyer's interface
// language does not decide this — a grower in Timiș gets a Romanian message
// whether the buyer browsed in English or not. SMS_LOCALE exists only so a
// demo to an English-speaking audience can read the message on screen.

import { formatQuantity } from "../units.ts";
import { whatsappLink } from "../phone.ts";
import { isLocale, type Locale } from "../i18n/index.ts";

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
  /** Defaults to Romanian — see the note above. */
  locale?: Locale;
};

/**
 * The sentence, per language.
 *
 * Romanian needs "de" before the produce when the quantity is a bare number
 * ("200 de kilograme de mere"), but not after a unit ("200 kg mere"). Since
 * every message here goes out with a unit, the simple form is always correct
 * and there is no numeral agreement to get wrong.
 */
const PHRASES: Record<Locale, { anon: string; wants: string; near: string; call: string; or: string; note: string }> = {
  ro: { anon: "Un cumparator", wants: "vrea", near: "langa", call: "Suna la", or: "sau WhatsApp", note: "Mentiune" },
  en: { anon: "Buyer", wants: "wants", near: "near", call: "Call", or: "or WhatsApp", note: "Note" },
};

/**
 * Which language the farmer's message is written in.
 *
 * Exported because the caller needs the same answer to pick the product label —
 * "Mere" belongs in a Romanian sentence and "Apples" in an English one, and the
 * two decisions cannot be allowed to disagree.
 */
export function smsLocale(requested?: Locale): Locale {
  if (requested) return requested;
  const configured = process.env.SMS_LOCALE?.toLowerCase();
  return isLocale(configured) ? configured : "ro";
}

/** Strip diacritics so the message bills as GSM-7 rather than UCS-2. */
function gsmSafe(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-̧̦ͯ]/g, "")
    .normalize("NFC");
}

export function composeSms(input: MessageInput): string {
  const locale = smsLocale(input.locale);
  const phrase = PHRASES[locale];

  // Product names are capitalised in the catalog ("Apples", "Mere") because
  // that is how they are shown in the UI; mid-sentence in an SMS they are not.
  const produce = input.productName.toLowerCase();

  const what = [
    input.quantity != null ? formatQuantity(input.quantity, input.unit) : null,
    input.variety ? `${input.variety} ${produce}` : produce,
  ]
    .filter(Boolean)
    .join(" ");

  // With a name, the farmer sees who is asking. Without one, "Buyer wants" and
  // "Un cumparator vrea" both still read as sentences — "Ion Popescu buyer
  // wants" does not.
  const who = input.buyerName ? input.buyerName : phrase.anon;

  const lines = [
    `ECOU: ${who} ${phrase.wants} ${what} ${phrase.near} ${input.placeName}.`,
    `${phrase.call} ${input.buyerPhone}`,
  ];

  if (input.includeWhatsapp) {
    const link = whatsappLink(input.buyerPhone);
    if (link) lines.push(`${phrase.or} ${link}`);
  }

  if (input.notes) lines.push(`${phrase.note}: ${input.notes}`);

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
