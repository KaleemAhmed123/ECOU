import { test } from "node:test";
import assert from "node:assert/strict";
import { composeSms, segmentCount, smsLocale } from "./message.ts";

// English explicitly, because the default is Romanian — the recipient is always
// a Romanian farm. The Romanian body has its own tests at the bottom.
const base = {
  locale: "en" as const,
  productName: "Apples",
  placeName: "Timisoara",
  buyerPhone: "+40722333444",
};

test("carries what, where and the number to call", () => {
  const body = composeSms({ ...base, quantity: 200, unit: "kg" });
  assert.match(body, /200 kg/);
  assert.match(body, /apples/i);
  assert.match(body, /Timisoara/);
  assert.match(body, /\+40722333444/);
});

test("a request with no quantity still produces a usable message", () => {
  // Quantity is payload, not a filter — a missing one must not block dispatch.
  const body = composeSms({ ...base, quantity: null, unit: null });
  assert.match(body, /apples/i);
  assert.match(body, /\+40722333444/);
  assert.doesNotMatch(body, /null|undefined|NaN/);
});

test("strips diacritics so the message bills as GSM-7", () => {
  const body = composeSms({ ...base, placeName: "Timișoara", quantity: 10, unit: "kg" });
  assert.match(body, /Timisoara/);
  assert.equal(segmentCount(body).encoding, "GSM-7");
});

test("reads as a sentence with and without a buyer name", () => {
  assert.match(composeSms({ ...base, quantity: 1, unit: "kg" }), /^ECOU: Buyer wants 1 kg apples/);
  assert.match(
    composeSms({ ...base, quantity: 1, unit: "kg", buyerName: "Ion Popescu" }),
    /^ECOU: Ion Popescu wants 1 kg apples/,
  );
});

test("variety and notes appear when given", () => {
  const body = composeSms({
    ...base,
    quantity: 5,
    unit: "crate",
    variety: "Golden",
    notes: "organic only",
  });
  assert.match(body, /Golden apples/);
  assert.match(body, /organic only/);
});

test("the WhatsApp link is opt-in and carries the buyer's number", () => {
  const without = composeSms({ ...base, quantity: 1, unit: "kg" });
  assert.doesNotMatch(without, /wa\.me/);

  const with_ = composeSms({ ...base, quantity: 1, unit: "kg", includeWhatsapp: true });
  assert.match(with_, /wa\.me\/40722333444/);
});

test("segment counting matches how carriers actually bill", () => {
  assert.deepEqual(segmentCount("short"), { segments: 1, encoding: "GSM-7" });

  // 160 is one segment; 161 splits into two at 153 each.
  assert.equal(segmentCount("a".repeat(160)).segments, 1);
  assert.equal(segmentCount("a".repeat(161)).segments, 2);

  // A single non-ASCII character drops the whole message to 70.
  const unicode = segmentCount("ș".repeat(71));
  assert.equal(unicode.encoding, "UCS-2");
  assert.equal(unicode.segments, 2);
});

test("a realistic demo message fits in one segment", () => {
  const body = composeSms({ ...base, quantity: 200, unit: "kg" });
  assert.equal(segmentCount(body).segments, 1, `too long (${body.length}): ${body}`);
});

// --------------------------------------------------------------- Romanian

const ro = {
  locale: "ro" as const,
  productName: "Mere",
  placeName: "Timișoara",
  buyerPhone: "+40722333444",
};

test("the farmer's message defaults to Romanian, not the buyer's language", () => {
  delete process.env.SMS_LOCALE;
  assert.equal(smsLocale(), "ro");

  // No `locale` given at all — this is the shape a careless caller produces,
  // and it must still reach the farmer in a language they read.
  const body = composeSms({ productName: "Mere", placeName: "Craiova", buyerPhone: "+40722333444", quantity: 200, unit: "kg" });
  assert.match(body, /vrea/);
  assert.doesNotMatch(body, /wants/);
});

test("SMS_LOCALE can force English for a demo audience", () => {
  process.env.SMS_LOCALE = "en";
  try {
    assert.equal(smsLocale(), "en");
    const body = composeSms({ productName: "Apples", placeName: "Craiova", buyerPhone: "+40722333444" });
    assert.match(body, /wants/);
  } finally {
    delete process.env.SMS_LOCALE;
  }
});

test("an explicit locale beats the environment", () => {
  process.env.SMS_LOCALE = "en";
  try {
    assert.match(composeSms({ ...ro, quantity: 10, unit: "kg" }), /vrea/);
  } finally {
    delete process.env.SMS_LOCALE;
  }
});

test("the Romanian body reads as a sentence and stays ASCII", () => {
  const body = composeSms({ ...ro, quantity: 200, unit: "kg", buyerName: "Ion Popescu" });

  assert.equal(body, "ECOU: Ion Popescu vrea 200 kg mere langa Timisoara. Suna la +40722333444");
  assert.equal(segmentCount(body).encoding, "GSM-7", "diacritics would triple the bill");
  assert.equal(segmentCount(body).segments, 1);
});

test("an anonymous Romanian buyer still reads correctly", () => {
  const body = composeSms({ ...ro, quantity: 5, unit: "crate" });
  assert.match(body, /^ECOU: Un cumparator vrea 5 crate mere langa Timisoara\./);
});

test("Romanian notes and WhatsApp use the Romanian words", () => {
  const body = composeSms({ ...ro, quantity: 1, unit: "kg", notes: "doar bio", includeWhatsapp: true });
  assert.match(body, /Mentiune: doar bio/);
  assert.match(body, /sau WhatsApp https:\/\/wa\.me\/40722333444/);
});
