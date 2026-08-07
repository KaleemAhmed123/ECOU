// Deterministic unit normalization.
//
// This is intentionally NOT the LLM's job. The model extracts the unit exactly
// as it was spoken ("quintal", "lada", "pounds"); conversion to kilograms
// happens here, in a lookup table, where it is testable and never hallucinated.
//
// SRS section 5 explicitly requires handling "kilograme", "kg" and "lada", so
// the Romanian spellings are present even though the POC UI runs in English.

export type UnitDef = {
  /** Stored on the request and shown in the UI. */
  canonical: string;
  /** Everything a buyer might say, lowercased and diacritic-stripped. */
  aliases: string[];
  /** Multiplier to kilograms, or null when the unit is not a weight. */
  kgFactor: number | null;
  /**
   * True when the factor is a convention rather than a fact - a crate is
   * roughly 20 kg, not exactly. The UI shows these with a "~" so nobody
   * mistakes an estimate for a measurement.
   */
  approximate?: boolean;
};

export const UNITS: UnitDef[] = [
  {
    canonical: "kg",
    aliases: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "kilograme", "kilograma"],
    kgFactor: 1,
  },
  {
    canonical: "g",
    aliases: ["g", "gr", "gram", "grams", "grame"],
    kgFactor: 0.001,
  },
  {
    canonical: "t",
    aliases: ["t", "ton", "tons", "tonne", "tonnes", "tona", "tone", "metric ton"],
    kgFactor: 1000,
  },
  {
    canonical: "quintal",
    aliases: ["q", "quintal", "quintals", "chintal", "chintale"],
    kgFactor: 100,
  },
  {
    canonical: "lb",
    aliases: ["lb", "lbs", "pound", "pounds"],
    kgFactor: 0.45359237,
  },
  {
    canonical: "oz",
    aliases: ["oz", "ounce", "ounces"],
    kgFactor: 0.028349523125,
  },
  {
    // SRS section 5 names "lada" specifically. A standard produce crate in
    // Romania is ~20 kg; growers vary, so this is flagged approximate.
    canonical: "crate",
    aliases: [
      "crate", "crates", "lada", "lade", "ladita", "ladite",
      "box", "boxes", "cutie", "cutii",
    ],
    kgFactor: 20,
    approximate: true,
  },
  {
    canonical: "bag",
    aliases: ["bag", "bags", "sac", "saci", "sack", "sacks"],
    kgFactor: 25,
    approximate: true,
  },
  {
    canonical: "l",
    aliases: ["l", "litre", "litres", "liter", "liters", "litru", "litri"],
    // Milk is ~1.03 kg/l; close enough to 1 for matching, flagged approximate.
    kgFactor: 1,
    approximate: true,
  },
  {
    canonical: "piece",
    aliases: ["piece", "pieces", "buc", "bucata", "bucati", "unit", "units", "item", "items"],
    kgFactor: null,
  },
  {
    canonical: "dozen",
    aliases: ["dozen", "dozens", "duzina"],
    kgFactor: null,
  },
];

// Combining marks to strip after NFD decomposition.
//   ̀-ͯ  the standard combining-diacritic block (covers the circumflex
//                  in a-circumflex/i-circumflex and the breve in a-breve)
//   ̦         COMBINING COMMA BELOW - what s-comma and t-comma decompose to.
//                  It sits OUTSIDE the standard block; omitting it is the
//                  classic Romanian text-normalization bug.
//   ̧         COMBINING CEDILLA - some sources encode s/t with cedilla
//                  instead of comma-below.
const COMBINING_MARKS = /[̀-̧̦ͯ]/g;

/** Lowercase, strip Romanian diacritics, drop punctuation, collapse whitespace. */
export function normalizeToken(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .normalize("NFC")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const UNIT_LOOKUP = new Map<string, UnitDef>();
for (const def of UNITS) {
  for (const alias of def.aliases) {
    UNIT_LOOKUP.set(normalizeToken(alias), def);
  }
}

export type UnitResolution = {
  /** Canonical unit name, or the raw input when unrecognized. */
  canonicalUnit: string;
  /** Quantity in kg, or null when the unit is not weight-convertible. */
  quantityKg: number | null;
  approximate: boolean;
  recognized: boolean;
};

/**
 * Resolve a spoken quantity + unit into kilograms.
 *
 * An unrecognized unit is NOT an error - the request still dispatches and the
 * farmer sees the buyer's original wording. Rejecting it would block a
 * legitimate request for the sake of a tidy number.
 */
export function resolveQuantity(
  quantity: number | null | undefined,
  unit: string | null | undefined,
): UnitResolution {
  const raw = (unit ?? "").trim();

  if (!raw) {
    // No unit spoken. Assume kg - it is the SRS's stated base unit and by far
    // the most likely intent for agricultural produce.
    return {
      canonicalUnit: "kg",
      quantityKg: typeof quantity === "number" ? quantity : null,
      approximate: false,
      recognized: false,
    };
  }

  const def = UNIT_LOOKUP.get(normalizeToken(raw));
  if (!def) {
    return { canonicalUnit: raw, quantityKg: null, approximate: false, recognized: false };
  }

  const kg =
    typeof quantity === "number" && def.kgFactor !== null
      ? Math.round(quantity * def.kgFactor * 1000) / 1000
      : null;

  return {
    canonicalUnit: def.canonical,
    quantityKg: kg,
    approximate: def.approximate ?? false,
    recognized: true,
  };
}

/** Human-readable quantity for the SMS body and confirmation screen. */
export function formatQuantity(
  quantity: number | null | undefined,
  unit: string | null | undefined,
): string {
  if (quantity == null) return unit ? `(unspecified) ${unit}` : "quantity not specified";
  const n = Number.isInteger(quantity)
    ? String(quantity)
    : String(Math.round(quantity * 100) / 100);
  return unit ? `${n} ${unit}` : n;
}

/** The unit list the extraction prompt is allowed to choose from. */
export const CANONICAL_UNITS = UNITS.map((u) => u.canonical);
