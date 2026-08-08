import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, foldForSearch } from "./slug.ts";

test("Romanian diacritics are transliterated, not deleted", () => {
  // The failure this guards against is "Căpșuni" -> "cpuni", which is what a
  // naive strip-non-ASCII produces and which no buyer would ever type.
  assert.equal(slugify("Căpșuni"), "capsuni");
  assert.equal(slugify("Vișine"), "visine");
  assert.equal(slugify("Cașcaval"), "cascaval");
  assert.equal(slugify("Urdă"), "urda");
  assert.equal(slugify("Grâu"), "grau");
  assert.equal(slugify("Țelină"), "telina");
  assert.equal(slugify("Pătrunjel rădăcină"), "patrunjel-radacina");
});

test("the cedilla forms of s and t fold the same as the comma forms", () => {
  // ș U+0219 vs ş U+015F — visually near-identical, different codepoints, and
  // NFD decomposes neither into a plain "s".
  assert.equal(slugify("Căpşuni"), slugify("Căpșuni"));
  assert.equal(slugify("Ţelină"), slugify("Țelină"));
  assert.equal(foldForSearch("roşii"), foldForSearch("roșii"));
});

test("slugs are URL-safe and free of stray hyphens", () => {
  assert.equal(slugify("Sweet Corn"), "sweet-corn");
  assert.equal(slugify("  spaced  out  "), "spaced-out");
  assert.equal(slugify("Ardei gras / capia"), "ardei-gras-capia");
  assert.equal(slugify("!!!"), "");
  assert.equal(slugify(""), "");
});

test("a long name is clamped without leaving a trailing hyphen", () => {
  const slug = slugify("a".repeat(59) + " bcd");
  assert.ok(slug.length <= 60);
  assert.doesNotMatch(slug, /-$/);
});

test("search folding is case- and diacritic-insensitive both ways", () => {
  // A buyer without a Romanian keyboard, and one with.
  assert.ok(foldForSearch("Căpșuni").includes(foldForSearch("capsuni")));
  assert.ok(foldForSearch("capsuni").includes(foldForSearch("Căpșuni")));
  assert.ok(foldForSearch("Lămâi").includes("lamai"));
  assert.equal(foldForSearch("  ROȘII  "), "rosii");
});

test("folding keeps spaces so multi-word names still match", () => {
  assert.equal(foldForSearch("Pepene verde"), "pepene verde");
});
