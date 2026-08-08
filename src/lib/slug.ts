// Turning a name into a URL segment.
//
// Its own module with its own tests because Romanian makes it non-obvious:
// naive slugification of "Căpșuni" gives "cpuni", and the two ways of writing
// ș and ț (comma-below, the correct one, and cedilla-below, the one Word and
// older keyboards produce) are different codepoints that NFD does not unify.
// Both have to survive as "s" and "t".

/** Comma-below and cedilla-below forms of the two letters NFD cannot fold. */
const S_FORMS = /[șşȘŞ]/g;
const T_FORMS = /[țţȚŢ]/g;

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(S_FORMS, "s")
    .replace(T_FORMS, "t")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    // A trailing hyphen can reappear after the length clamp.
    .replace(/-+$/, "");
}

/**
 * The same folding, without the hyphenation — for comparing what someone typed
 * against what is stored. A buyer without a Romanian keyboard types "capsuni"
 * and must still find "Căpșuni"; a buyer with one types "Căpșuni" and must too.
 */
export function foldForSearch(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(S_FORMS, "s")
    .replace(T_FORMS, "t")
    .toLowerCase()
    .trim();
}
