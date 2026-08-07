import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeToken, resolveQuantity, formatQuantity } from "./units.ts";

// --- diacritics ------------------------------------------------------------
// SRS section 5 requires diacritics in city names to be handled. s-comma and
// t-comma decompose to a combining mark outside the usual block, so these
// cases are the ones that actually catch a broken normalizer.

test("normalizeToken strips Romanian diacritics", () => {
  assert.equal(normalizeToken("Timișoara"), "timisoara");
  assert.equal(normalizeToken("Brașov"), "brasov");
  assert.equal(normalizeToken("Constanța"), "constanta");
  assert.equal(normalizeToken("Vâlcea"), "valcea");
  assert.equal(normalizeToken("Bistrița-Năsăud"), "bistrita-nasaud");
  assert.equal(normalizeToken("Iași"), "iasi");
  assert.equal(normalizeToken("ladă"), "lada");
  assert.equal(normalizeToken("Mureș"), "mures");
});

test("normalizeToken handles the cedilla spellings some sources emit", () => {
  // ş/ţ (cedilla) rather than ș/ț (comma below) - common in older data.
  assert.equal(normalizeToken("Timişoara"), "timisoara");
  assert.equal(normalizeToken("Constanţa"), "constanta");
});

test("normalizeToken drops punctuation and collapses whitespace", () => {
  assert.equal(normalizeToken("  10 KG.  "), "10 kg");
  assert.equal(normalizeToken("Satu   Mare"), "satu mare");
});

// --- conversion ------------------------------------------------------------

test("resolveQuantity converts common weight units to kg", () => {
  assert.deepEqual(resolveQuantity(10, "kg"), {
    canonicalUnit: "kg", quantityKg: 10, approximate: false, recognized: true,
  });
  assert.equal(resolveQuantity(1, "quintal").quantityKg, 100);
  assert.equal(resolveQuantity(2, "tonnes").quantityKg, 2000);
  assert.equal(resolveQuantity(500, "grams").quantityKg, 0.5);
  assert.equal(resolveQuantity(10, "pounds").quantityKg, 4.536);
});

test("resolveQuantity accepts Romanian unit words per SRS section 5", () => {
  assert.equal(resolveQuantity(5, "kilograme").quantityKg, 5);
  assert.equal(resolveQuantity(3, "ladă").quantityKg, 60);
  assert.equal(resolveQuantity(3, "lada").quantityKg, 60);
  assert.equal(resolveQuantity(2, "saci").quantityKg, 50);
});

test("crate and bag conversions are flagged approximate", () => {
  assert.equal(resolveQuantity(1, "crate").approximate, true);
  assert.equal(resolveQuantity(1, "bag").approximate, true);
  assert.equal(resolveQuantity(1, "kg").approximate, false);
});

test("non-weight units resolve but yield no kg", () => {
  const r = resolveQuantity(30, "pieces");
  assert.equal(r.recognized, true);
  assert.equal(r.canonicalUnit, "piece");
  assert.equal(r.quantityKg, null);
});

test("a missing unit assumes kg without claiming recognition", () => {
  const r = resolveQuantity(10, null);
  assert.equal(r.canonicalUnit, "kg");
  assert.equal(r.quantityKg, 10);
  assert.equal(r.recognized, false);
});

test("an unknown unit is preserved rather than rejected", () => {
  const r = resolveQuantity(5, "wheelbarrows");
  assert.equal(r.recognized, false);
  assert.equal(r.canonicalUnit, "wheelbarrows");
  assert.equal(r.quantityKg, null);
});

test("a missing quantity never invents one", () => {
  assert.equal(resolveQuantity(null, "kg").quantityKg, null);
  assert.equal(resolveQuantity(undefined, "quintal").quantityKg, null);
});

// --- formatting ------------------------------------------------------------

test("formatQuantity produces SMS-ready text", () => {
  assert.equal(formatQuantity(10, "kg"), "10 kg");
  assert.equal(formatQuantity(2.5, "crate"), "2.5 crate");
  assert.equal(formatQuantity(null, null), "quantity not specified");
});
