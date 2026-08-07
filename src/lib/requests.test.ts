// mergeFields is the only pure part of the request lifecycle, and it is the part
// most likely to break quietly: a dropped field means re-asking a question the
// buyer already answered, which is invisible in code review and obvious on stage.
import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeFields } from "./requests.ts";

test("a later round fills gaps without discarding earlier answers", () => {
  const round1 = {
    transcript: "I am looking for some tomatoes.",
    productId: 20,
    buyerName: "Kaleem Ahmed",
    quantity: null,
    cityId: null,
  };
  const round2 = { transcript: "In Cluj-Napoca, please.", cityId: 7, countyId: 3 };

  const merged = mergeFields(round1, round2);

  assert.equal(merged.productId, 20, "the product named in round one must survive");
  assert.equal(merged.buyerName, "Kaleem Ahmed");
  assert.equal(merged.cityId, 7);
  assert.equal(merged.countyId, 3);
  assert.equal(merged.transcript, "I am looking for some tomatoes. In Cluj-Napoca, please.");
});

test("an explicit correction in a later round wins", () => {
  const merged = mergeFields({ productId: 20, quantity: 5 }, { productId: 1, quantity: 200 });
  assert.equal(merged.productId, 1);
  assert.equal(merged.quantity, 200);
});

test("a field the model simply omitted is not treated as a correction", () => {
  // The follow-up prompt carries the established values, so the model usually
  // echoes them back — but a null must never wipe out a known answer.
  const merged = mergeFields(
    { productId: 1, buyerPhone: "6306026859", buyerName: "Kaleem Ahmed" },
    { productId: null, buyerPhone: null, buyerName: null, cityId: 3 },
  );
  assert.equal(merged.productId, 1);
  assert.equal(merged.buyerPhone, "6306026859");
  assert.equal(merged.buyerName, "Kaleem Ahmed");
  assert.equal(merged.cityId, 3);
});

test("merging onto nothing keeps the first round intact", () => {
  const merged = mergeFields({}, { productId: 1, buyerName: "Ion", transcript: "hello" });
  assert.equal(merged.productId, 1);
  assert.equal(merged.buyerName, "Ion");
  assert.equal(merged.transcript, "hello");
});
