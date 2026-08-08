// Voice → structured request, in one Gemini call.
//
// Gemini takes the audio natively, so transcription and extraction are the same
// request rather than Whisper-then-a-second-model. That halves the latency the
// buyer feels and removes a whole class of bug where the transcript is fine but
// the second model reads it differently than we do.
//
// Two rules hold this together:
//
//  1. The model picks ids from the real catalog or returns null. It is never
//     asked for a product *name*, so there is nothing to fuzzy-match afterwards.
//  2. Whatever it returns is checked against the catalog anyway. A model that
//     invents id 999 gets a null, not a crash — see `sanitize` below. Grounding
//     is a prompt technique, not a guarantee, and this is the guarantee.
//
// Arithmetic is deliberately absent: the model reports the number and the unit
// as spoken, and src/lib/units.ts converts. See the note there for why.

import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import {
  type Catalog,
  productPromptBlock,
  cityPromptBlock,
  countyPromptBlock,
} from "./catalog.ts";
import { CANONICAL_UNITS } from "./units.ts";
import { isLocale, type Locale } from "./i18n/index.ts";

export type ExtractionFields = {
  transcript: string;
  /**
   * The language the buyer actually spoke, which is not necessarily the one the
   * interface is in — a Romanian speaker who lands on the English page still
   * speaks Romanian, and the follow-up question has to switch to meet them.
   */
  language: Locale;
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
  confidence: number;
};

export type ExtractionResult = {
  fields: ExtractionFields;
  /** Exactly what the model returned, stored on the request for debugging. */
  raw: unknown;
};

// Zod mirrors the response schema because responseSchema is a strong hint to
// the model, not a validator on the wire — malformed JSON and out-of-range
// numbers both still happen.
const ExtractionSchema = z.object({
  transcript: z.string().default(""),
  language: z.string().nullable().default(null),
  productId: z.number().int().nullable().default(null),
  rawProductText: z.string().nullable().default(null),
  quantity: z.number().nullable().default(null),
  unit: z.string().nullable().default(null),
  cityId: z.number().int().nullable().default(null),
  countyId: z.number().int().nullable().default(null),
  rawLocationText: z.string().nullable().default(null),
  buyerPhone: z.string().nullable().default(null),
  buyerName: z.string().nullable().default(null),
  variety: z.string().nullable().default(null),
  notes: z.string().nullable().default(null),
  confidence: z.number().min(0).max(1).default(0.5),
});

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    transcript: {
      type: Type.STRING,
      description:
        "Verbatim transcription of everything the buyer said, in the language they said it.",
    },
    language: {
      type: Type.STRING,
      nullable: true,
      description: "'ro' if the buyer spoke Romanian, 'en' if English.",
    },
    productId: {
      type: Type.INTEGER,
      nullable: true,
      description: "Product id from the catalog, or null if none clearly matches.",
    },
    rawProductText: {
      type: Type.STRING,
      nullable: true,
      description: "The product words the buyer actually used.",
    },
    quantity: {
      type: Type.NUMBER,
      nullable: true,
      description: "The number the buyer said. Never converted, never estimated.",
    },
    unit: {
      type: Type.STRING,
      nullable: true,
      description: "Unit as spoken, mapped to a canonical unit when it is obvious.",
    },
    cityId: { type: Type.INTEGER, nullable: true, description: "City id, or null." },
    countyId: { type: Type.INTEGER, nullable: true, description: "County id, or null." },
    rawLocationText: {
      type: Type.STRING,
      nullable: true,
      description: "The place words the buyer actually used.",
    },
    buyerPhone: {
      type: Type.STRING,
      nullable: true,
      description: "Digits only if the buyer spoke a phone number, else null.",
    },
    buyerName: {
      type: Type.STRING,
      nullable: true,
      description: "The buyer's own name if they introduce themselves, else null.",
    },
    variety: { type: Type.STRING, nullable: true, description: "e.g. Golden, Jonathan." },
    notes: {
      type: Type.STRING,
      nullable: true,
      description: "Anything else relevant: organic, delivery timing, packaging.",
    },
    confidence: {
      type: Type.NUMBER,
      description: "0-1, how confident you are in the product and location.",
    },
  },
  required: ["transcript", "confidence"],
};

function systemInstruction(catalog: Catalog, uiLocale: Locale): string {
  const expectation =
    uiLocale === "ro"
      ? "The interface is in Romanian, so Romanian is the more likely language — but do not assume it."
      : "The interface is in English, so English is the more likely language — but do not assume it.";

  return `You take a voice message from a produce buyer in Romania and turn it into a
structured purchase request. You are the only step between what someone said out
loud and an SMS that goes to a real farmer, so accuracy matters more than
completeness.

RULES

1. Products, cities and counties come from the catalogs below. Return the id.
   If nothing in the catalog clearly matches what the buyer wants, return null —
   do not pick the nearest thing. A null produces a follow-up question, which is
   recoverable. A wrong id texts the wrong farmers, which is not.

2. Never do arithmetic and never convert units. If the buyer says "two crates",
   return quantity 2 and unit "crate". If they say "half a ton", return
   quantity 0.5 and unit "t". Converting to kilograms happens elsewhere.

3. Never invent a quantity. No number spoken means quantity null. "Some apples"
   is a request with no quantity, not a request for one apple.

4. If the buyer names a city, set cityId AND the countyId that city belongs to.
   If they name only a county, set countyId and leave cityId null.

5. buyerPhone: only if the buyer actually speaks a phone number. Return the
   digits as heard, including any leading zero, with no spaces. Do not guess at
   digits you could not hear clearly — return null instead. This field is
   verified by the buyer on screen before anything is sent.

6. buyerName: the buyer's own name if they introduce themselves — "this is Kaleem
   Ahmed", "my name is Ion". The name only, no greeting and no title. Null if
   they never say it. This is the name the farmer sees, so do not guess at it.

7. transcript is verbatim, in the language it was spoken, with Romanian
   diacritics written properly: "Timișoara", not "Timisoara". Include the parts
   you could not map to anything.

8. LANGUAGE. Buyers speak Romanian or English, and you must handle both equally
   well. ${expectation}
   Set \`language\` to "ro" or "en" for what was actually spoken. Mixed speech —
   an English sentence with Romanian produce names, or the reverse — is normal
   here; report the language of the sentence, not of the produce word.
   The catalog below gives each product's English and Romanian names, so both
   "I need apples" and "am nevoie de mere" resolve to the same id.

9. ROMANIAN NUMBERS AND UNITS. Romanian spoken quantities are written out in
   full and must become digits: "zece" = 10, "douăzeci" = 20, "o sută" = 100,
   "o sută cincizeci" = 150, "jumătate de tonă" = quantity 0.5 unit "t",
   "o mie" = 1000. "kilograme", "kile" and "kg" are all the unit "kg". A "ladă"
   (plural "lăzi") is a crate: unit "crate". A "chintal" is unit "quintal".
   Still no arithmetic — "două lăzi și jumătate" is quantity 2.5, unit "crate",
   because that is reading a number, not computing one.

10. Romanian place names are frequently mis-heard. Match against the CITIES and
   COUNTIES lists below by sound as well as spelling, and return the id — but if
   two entries are equally plausible, return null and let the follow-up question
   settle it. Guessing between Bacău and Bihor is worse than asking.

CANONICAL UNITS
${CANONICAL_UNITS.join(", ")}

PRODUCTS  (id, English name / Romanian name, category)
${productPromptBlock(catalog)}

CITIES  (id, name, county)
${cityPromptBlock(catalog)}

COUNTIES  (id, name)
${countyPromptBlock(catalog)}`;
}

/**
 * Fields already collected, rendered for a follow-up round. The model gets what
 * we know so a buyer answering "Timișoara" to "which city?" does not wipe out
 * the product they named in the first breath.
 */
function priorBlock(prior: Partial<ExtractionFields>): string {
  const known = [
    prior.productId != null ? `productId: ${prior.productId}` : null,
    prior.quantity != null ? `quantity: ${prior.quantity} ${prior.unit ?? ""}`.trim() : null,
    prior.cityId != null ? `cityId: ${prior.cityId}` : null,
    prior.countyId != null ? `countyId: ${prior.countyId}` : null,
    prior.buyerPhone ? `buyerPhone: ${prior.buyerPhone}` : null,
    prior.buyerName ? `buyerName: ${prior.buyerName}` : null,
    prior.variety ? `variety: ${prior.variety}` : null,
    prior.language ? `language: ${prior.language}` : null,
  ].filter(Boolean);

  if (!known.length) return "";

  return `

ALREADY ESTABLISHED — this audio is the buyer answering a follow-up question.
Carry these values through unless the buyer explicitly corrects one, and fill in
what is still missing.
${known.join("\n")}`;
}

/**
 * Anything the model returns that is not in the catalog becomes null, and a city
 * always implies its own county. This is the layer that lets the rest of the
 * codebase treat a non-null productId as certainly real.
 */
function sanitize(
  parsed: z.infer<typeof ExtractionSchema>,
  catalog: Catalog,
  uiLocale: Locale,
): ExtractionFields {
  const productId =
    parsed.productId != null && catalog.productById.has(parsed.productId)
      ? parsed.productId
      : null;

  const city = parsed.cityId != null ? catalog.cityById.get(parsed.cityId) ?? null : null;

  let countyId =
    parsed.countyId != null && catalog.countyById.has(parsed.countyId) ? parsed.countyId : null;

  // A city is the more specific signal, so it wins if the two disagree.
  if (city) countyId = city.countyId;

  // A model that answers "romanian" or "ro-RO" instead of "ro" should not cost
  // the buyer their language; anything unrecognisable falls back to the UI.
  const reported = parsed.language?.trim().toLowerCase().slice(0, 2);
  const language: Locale = isLocale(reported) ? reported : uiLocale;

  return {
    transcript: parsed.transcript.trim(),
    language,
    productId,
    rawProductText: parsed.rawProductText?.trim() || null,
    quantity: parsed.quantity != null && parsed.quantity > 0 ? parsed.quantity : null,
    unit: parsed.unit?.trim() || null,
    cityId: city?.id ?? null,
    countyId,
    rawLocationText: parsed.rawLocationText?.trim() || null,
    buyerPhone: parsed.buyerPhone?.trim() || null,
    buyerName: parsed.buyerName?.trim() || null,
    variety: parsed.variety?.trim() || null,
    notes: parsed.notes?.trim() || null,
    confidence: parsed.confidence,
  };
}

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!client) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not set. Add it to .env — see .env.example.");
    }
    client = new GoogleGenAI({ apiKey });
  }
  return client;
}

export class ExtractionError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "ExtractionError";
  }
}

type ExtractInput =
  | { kind: "audio"; data: string; mimeType: string }
  | { kind: "text"; text: string };

/**
 * Default model, pinned deliberately.
 *
 * gemini-2.5-flash is gone — the API returns 404 "no longer available to new
 * users" for keys issued after its retirement, which is a confusing failure to
 * hit the night before a demo.
 *
 * 3.5-flash was the fastest of what remained, but its free tier allows only
 * **20 requests a day** — which a single afternoon of testing exhausts, and
 * which would end a client demo mid-sentence. 3.1-flash-lite answers in about
 * the same time with a far higher free ceiling, and transcribes Romanian place
 * names just as accurately in testing (3.5-flash and 3.6-flash both get
 * "Timișoara"; flash-lite-latest returns "Timishwara").
 *
 * If billing is enabled on the key, gemini-3.6-flash is the better model and
 * the ceiling stops mattering — set GEMINI_MODEL and it will be used.
 *
 * An alias like gemini-flash-latest would silently move under us between the
 * build and the demo, so this is a fixed version.
 */
const DEFAULT_MODEL = "gemini-3.1-flash-lite";

/** Models on the Gemini 3.x line reject thinkingBudget outright, with a bare
 *  400 INVALID_ARGUMENT that says nothing about which argument. */
function isInvalidArgument(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes("INVALID_ARGUMENT") || message.includes('"code":400');
}

/**
 * Turn a Gemini failure into something worth reading.
 *
 * This existed as a single "The speech model could not be reached" for every
 * failure, which is the least useful thing it could have said: the actual cause
 * was almost always a quota ceiling, and the message sent whoever hit it looking
 * for a network problem that was not there. Quota, a retired model and a bad key
 * are all operator-fixable, and all say so now.
 */
function describeModelError(err: unknown, model: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number } | null)?.status;

  if (status === 429 || raw.includes('"code":429')) {
    const limit = raw.match(/limit: (\d+)/)?.[1];
    const perDay = limit ? ` (${limit} requests/day)` : "";
    return (
      `Gemini's free-tier quota for ${model} is used up${perDay}. ` +
      `It resets at midnight Pacific time. Switch GEMINI_MODEL to a model with ` +
      `headroom, or enable billing on the API key.`
    );
  }

  if (status === 404 || raw.includes('"code":404')) {
    return (
      `The model ${model} is not available to this API key. Newer keys cannot ` +
      `use some older models even though they still appear in the model list. ` +
      `Set GEMINI_MODEL to one this key can call.`
    );
  }

  if (status === 401 || status === 403 || raw.includes('"code":403')) {
    return "The Gemini API key was rejected. Check GEMINI_API_KEY in .env.";
  }

  if (status === 503 || raw.includes('"code":503')) {
    return "Gemini is temporarily overloaded. Try that again in a moment.";
  }

  return "The speech model could not be reached.";
}

async function run(
  input: ExtractInput,
  catalog: Catalog,
  prior: Partial<ExtractionFields> = {},
  uiLocale: Locale = "en",
): Promise<ExtractionResult> {
  const parts =
    input.kind === "audio"
      ? [
          { inlineData: { mimeType: input.mimeType, data: input.data } },
          { text: "Extract the purchase request from this audio." },
        ]
      : [{ text: `Extract the purchase request from this message:\n\n${input.text}` }];

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const config = {
    systemInstruction: systemInstruction(catalog, uiLocale) + priorBlock(prior),
    responseMimeType: "application/json",
    responseSchema,
    // Extraction is a reading task, not a reasoning one. Temperature 0 keeps a
    // re-run of the same audio from landing on a different farmer.
    temperature: 0,
  };

  const client = getClient();
  const contents = [{ role: "user", parts }];

  let response;
  try {
    response = await client.models.generateContent({
      model,
      contents,
      config: { ...config, thinkingConfig: { thinkingBudget: 0 } },
    });
  } catch (err) {
    if (!isInvalidArgument(err)) {
      throw new ExtractionError(describeModelError(err, model), err);
    }
    // Someone pointed GEMINI_MODEL at a 3.x model, which refuses to have its
    // thinking disabled. Retry without rather than fail — a slower answer is a
    // better outcome on stage than no answer.
    try {
      response = await client.models.generateContent({ model, contents, config });
    } catch (retryErr) {
      throw new ExtractionError(describeModelError(retryErr, model), retryErr);
    }
  }

  const text = response.text;
  if (!text) {
    throw new ExtractionError("The speech model returned nothing. The audio may be silent.");
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new ExtractionError("The speech model returned malformed JSON.", err);
  }

  const parsed = ExtractionSchema.safeParse(json);
  if (!parsed.success) {
    throw new ExtractionError(`Extraction failed validation: ${parsed.error.message}`, json);
  }

  return { fields: sanitize(parsed.data, catalog, uiLocale), raw: json };
}

export function extractFromAudio(
  audioBase64: string,
  mimeType: string,
  catalog: Catalog,
  prior: Partial<ExtractionFields> = {},
  uiLocale: Locale = "en",
): Promise<ExtractionResult> {
  return run({ kind: "audio", data: audioBase64, mimeType }, catalog, prior, uiLocale);
}

export function extractFromText(
  text: string,
  catalog: Catalog,
  prior: Partial<ExtractionFields> = {},
  uiLocale: Locale = "en",
): Promise<ExtractionResult> {
  return run({ kind: "text", text }, catalog, prior, uiLocale);
}
