import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRomanianPhone,
  normalizePhone,
  formatPhoneForDisplay,
  whatsappLink,
} from "./phone.ts";

test("accepts the common Romanian mobile spellings", () => {
  for (const input of [
    "0722333444",
    "+40722333444",
    "0040722333444",
    "40722333444",
    "722333444",
  ]) {
    const r = normalizeRomanianPhone(input);
    assert.equal(r.e164, "+40722333444", `failed for ${input}`);
    assert.equal(r.valid, true);
    assert.equal(r.isMobile, true);
  }
});

test("tolerates the separators speech-to-text inserts into spoken digits", () => {
  for (const input of [
    "0722 333 444",
    "0722-333-444",
    "0722.333.444",
    "  +40 722 333 444  ",
    "0 7 2 2 3 3 3 4 4 4",
  ]) {
    assert.equal(normalizeRomanianPhone(input).e164, "+40722333444", `failed for ${input}`);
  }
});

test("flags landlines as unable to receive SMS", () => {
  const r = normalizeRomanianPhone("0212345678");
  assert.equal(r.e164, "+40212345678");
  assert.equal(r.valid, true);
  assert.equal(r.isMobile, false);
  assert.match(r.reason ?? "", /landline/i);
});

test("rejects wrong-length input rather than guessing", () => {
  const short = normalizeRomanianPhone("072233");
  assert.equal(short.valid, false);
  assert.equal(short.e164, null);
  assert.match(short.reason ?? "", /short/i);

  const long = normalizeRomanianPhone("07223334445556");
  assert.equal(long.valid, false);
  assert.match(long.reason ?? "", /long/i);
});

test("rejects empty input", () => {
  for (const input of [null, undefined, "", "   "]) {
    assert.equal(normalizeRomanianPhone(input).valid, false);
  }
});

test("display and WhatsApp helpers", () => {
  assert.equal(formatPhoneForDisplay("+40722333444"), "+40 722 333 444");
  assert.equal(formatPhoneForDisplay(null), "");
  assert.equal(whatsappLink("+40722333444"), "https://wa.me/40722333444");
  assert.equal(whatsappLink(null), null);
});

// --- international / non-Romanian buyers -----------------------------------
// The buyer field has to cope with a tester in India speaking their own number.
// Producers stay strictly Romanian; only the buyer's number is flexible.

test("an Indian mobile validates when the home region is IN", () => {
  const r = normalizePhone("6306026859", "IN");
  assert.equal(r.e164, "+916306026859");
  assert.equal(r.valid, true);
  assert.equal(r.isMobile, true);
  assert.equal(r.region, "IN");
});

test("the same Indian number is rejected under Romanian rules", () => {
  const r = normalizePhone("6306026859", "RO");
  assert.equal(r.valid, false);
  assert.match(r.reason ?? "", /too long/i);
});

test("a full international number is believed regardless of home region", () => {
  for (const input of ["+91 63060 26859", "0091 6306026859", "+916306026859"]) {
    const r = normalizePhone(input, "RO");
    assert.equal(r.e164, "+916306026859", `failed for ${input}`);
    assert.equal(r.isMobile, true);
    assert.equal(r.region, "IN");
  }
});

test("a Romanian number still works when the home region is IN", () => {
  const r = normalizePhone("+40722333444", "IN");
  assert.equal(r.e164, "+40722333444");
  assert.equal(r.region, "RO");
  assert.equal(r.isMobile, true);
});

test("Indian landlines are flagged as unable to receive SMS", () => {
  const r = normalizePhone("1123456789", "IN");
  assert.equal(r.valid, true);
  assert.equal(r.isMobile, false);
  assert.match(r.reason ?? "", /landline/i);
});

test("a country we have no rules for is accepted on its E.164 form", () => {
  const r = normalizePhone("+442071838750", "RO");
  assert.equal(r.e164, "+442071838750");
  assert.equal(r.valid, true);
  assert.equal(r.region, "INTL");
});

test("nonsense international lengths are still rejected", () => {
  assert.equal(normalizePhone("+123", "RO").valid, false);
  assert.equal(normalizePhone("+1234567890123456789", "RO").valid, false);
});

test("normalizeRomanianPhone stays strict — producers are Romanian farms", () => {
  assert.equal(normalizeRomanianPhone("6306026859").valid, false);
});

test("display formatting follows the number's own country", () => {
  assert.equal(formatPhoneForDisplay("+40722333444"), "+40 722 333 444");
  assert.equal(formatPhoneForDisplay("+916306026859"), "+91 63060 26859");
});
