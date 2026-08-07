import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeRomanianPhone, formatPhoneForDisplay, whatsappLink } from "./phone.ts";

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
