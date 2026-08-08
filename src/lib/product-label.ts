// How a product is written for a human, in their language.
//
// Its own file, and free of any import that touches the database, because both
// the server and the browser need it: the directory renders on the server, the
// confirmation form's dropdown renders on the client, and a label that differs
// between the two is a hydration mismatch.
//
// Display only. Every id, log line, match query and SMS body stays on the
// English name, so a message in the admin log means the same thing to whoever
// reads it.

import type { Locale } from "./i18n/index.ts";

export type Nameable = { name: string; nameRo?: string | null };

export function productName(product: Nameable, locale: Locale): string {
  if (locale === "ro") return product.nameRo?.trim() || product.name;
  return product.name;
}

/**
 * Lowercased for mid-sentence use ("nobody nearby lists apples").
 *
 * Romanian keeps proper nouns capitalised the same way English does, and no
 * catalogue entry in either language is a proper noun, so a plain toLowerCase
 * is right for both. `toLocaleLowerCase` would be wrong for Turkish and is
 * identical here — it is not used, deliberately, so nobody has to wonder.
 */
export function productNameLower(product: Nameable, locale: Locale): string {
  return productName(product, locale).toLowerCase();
}
