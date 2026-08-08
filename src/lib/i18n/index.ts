// Locale plumbing shared by server and client.
//
// Nothing in here touches next/headers, so it is safe to import from a client
// component. Server-only detection lives in ./server.ts.
//
// On Romanian plurals: the language has three agreement classes, not two —
// "1 producător", "2 producători", but "21 de producători". Rather than carry a
// third string for every countable phrase, the dictionary keeps singular and
// plural and the "de" is attached to the *number* when it is substituted. That
// is where the rule actually belongs, and it makes every "{count} X" string in
// ro.ts correct without the translator having to think about it.

import { en, type Dictionary } from "./en.ts";
import { ro } from "./ro.ts";

export const LOCALES = ["en", "ro"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_COOKIE = "ecou_locale";

/** Romania is the target market, so an unknown visitor is assumed Romanian. */
export const FALLBACK_LOCALE: Locale = "ro";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  ro: "Română",
};

/** BCP-47 tags for `lang=`, speech synthesis and Intl formatters. */
export const LOCALE_TAGS: Record<Locale, string> = {
  en: "en-GB",
  ro: "ro-RO",
};

const DICTIONARIES: Record<Locale, Dictionary> = {
  en: en as unknown as Dictionary,
  ro,
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES[FALLBACK_LOCALE];
}

export type { Dictionary };

/**
 * Romanian requires "de" between the number and the noun for counts whose last
 * two digits are 0 or 20-99: 19 produse, 20 de produse, 101 produse.
 */
function countToken(locale: Locale, n: number): string {
  if (locale !== "ro") return String(n);
  const tail = Math.abs(n) % 100;
  return n !== 0 && (tail === 0 || tail >= 20) ? `${n} de` : String(n);
}

/**
 * Expand `{name}` placeholders. Unknown names are left as-is rather than
 * blanked — a visible `{product}` is a bug report; a silent gap is not.
 */
export function fmt(
  template: string,
  vars: Record<string, string | number> = {},
  locale: Locale = FALLBACK_LOCALE,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => {
    if (!(key in vars)) return whole;
    const value = vars[key];
    if (typeof value === "number") {
      return key === "count" ? countToken(locale, value) : String(value);
    }
    return value;
  });
}

/**
 * Pick the singular or plural string and expand `{count}` in one step.
 *
 *   plural(locale, n, d.directory.producerCount, d.directory.producerCountPlural)
 */
export function plural(
  locale: Locale,
  count: number,
  one: string,
  many: string,
  vars: Record<string, string | number> = {},
): string {
  return fmt(count === 1 ? one : many, { count, ...vars }, locale);
}

/**
 * The best locale from an Accept-Language header. Quality values are ignored —
 * with two supported languages, first-mentioned wins is the same answer in
 * every realistic header and needs no parser.
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const tag = part.split(";")[0].trim().toLowerCase();
    if (tag.startsWith("ro")) return "ro";
    if (tag.startsWith("en")) return "en";
  }
  return null;
}
