import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRomanianPhone,
  normalizeProducerPhone,
  normalizePhone,
  matchesAnyPhone,
  parsePhoneList,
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

  // Written in full, a foreign number is unambiguous rather than salvageable —
  // and the admin producer form is where someone would paste one in.
  for (const foreign of ["+916306026859", "0091 63060 26859", "+442071838750"]) {
    const r = normalizeRomanianPhone(foreign);
    assert.equal(r.valid, false, `accepted ${foreign}`);
    assert.equal(r.e164, null);
    assert.match(r.reason ?? "", /Romanian/i);
  }

  // The buyer's number is a different question and still takes them.
  assert.equal(normalizePhone("+916306026859", "RO").valid, true);
});

test("the demo handset is the one producer number allowed to be foreign", () => {
  const demo = "+91 63060 26859";

  const accepted = normalizeProducerPhone("+916306026859", demo);
  assert.equal(accepted.valid, true);
  assert.equal(accepted.isMobile, true);
  assert.equal(accepted.e164, "+916306026859");
  assert.equal(accepted.region, "IN");

  // Typed with different spacing in .env than in the form — matched on digits.
  assert.equal(normalizeProducerPhone("0091-63060-26859", demo).valid, true);

  // A different foreign number is still refused, exception or not.
  assert.equal(normalizeProducerPhone("+919999999999", demo).valid, false);

  // With no demo number configured the rule is plain Romanian again.
  assert.equal(normalizeProducerPhone("+916306026859", null).valid, false);
  assert.equal(normalizeProducerPhone("+916306026859").valid, false);

  // Romanian numbers are unaffected either way.
  for (const demoPhone of [demo, null]) {
    const r = normalizeProducerPhone("0722 333 444", demoPhone);
    assert.equal(r.e164, "+40722333444");
    assert.equal(r.isMobile, true);
  }

  // An empty demo setting must not turn every blank field into the exception.
  assert.equal(normalizeProducerPhone("", "").valid, false);
});

test("several demo handsets can be allowed at once", () => {
  // The presenter's phone and the client's, so both ring in the room.
  const list = "+91 63060 26859, +91 99999 99999";

  for (const allowed of ["+916306026859", "+919999999999", "0091 99999 99999"]) {
    assert.equal(normalizeProducerPhone(allowed, list).valid, true, `refused ${allowed}`);
  }

  // Anything not on the list is still held to Romanian rules.
  assert.equal(normalizeProducerPhone("+918888888888", list).valid, false);
  assert.equal(normalizeProducerPhone("+442071838750", list).valid, false);

  // An array is accepted as readily as the comma-separated string, because the
  // env var is split once and passed around as a list.
  assert.equal(normalizeProducerPhone("+919999999999", ["+919999999999"]).valid, true);
  assert.equal(normalizeProducerPhone("+919999999999", []).valid, false);

  // Blanks and stray separators in a hand-edited .env must not widen the rule.
  for (const messy of ["", ",", " , , "]) {
    assert.equal(parsePhoneList(messy).length, 0, `"${messy}" should parse to nothing`);
    assert.equal(matchesAnyPhone("+916306026859", messy), false);
  }
  assert.deepEqual(parsePhoneList("+40722333444, ,+916306026859"), [
    "+40722333444",
    "+916306026859",
  ]);
});

test("matchesAnyPhone is the one rule the form and the sender share", () => {
  const list = ["+91 63060 26859"];

  // Written any of the ways a person types it, or the way we store it.
  for (const written of ["+916306026859", "+91 63060 26859", "0091-63060-26859"]) {
    assert.equal(matchesAnyPhone(written, list), true, `missed ${written}`);
  }

  assert.equal(matchesAnyPhone(null, list), false);
  assert.equal(matchesAnyPhone("", list), false);
  assert.equal(matchesAnyPhone("+916306026859", null), false);
  // A prefix must not count as a match, or a shorter number would ring by
  // accident: 6306026859 is not 630602685.
  assert.equal(matchesAnyPhone("+91630602685", list), false);
});

test("display formatting follows the number's own country", () => {
  assert.equal(formatPhoneForDisplay("+40722333444"), "+40 722 333 444");
  assert.equal(formatPhoneForDisplay("+916306026859"), "+91 63060 26859");
});
