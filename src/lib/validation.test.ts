import { test } from "node:test";
import assert from "node:assert/strict";
import { missingFields, blockingFields, isDispatchable, nextQuestion } from "./validation.ts";
import type { Catalog } from "./catalog.ts";

// Just enough catalog to name things in questions.
const catalog = {
  products: [],
  cities: [],
  counties: [],
  productById: new Map([
    [1, { id: 1, name: "Apples", slug: "apples", category: "FRUIT", aliases: [], imported: false, seasonMonths: [] }],
  ]),
  cityById: new Map([[7, { id: 7, name: "Timișoara", slug: "timisoara", countyId: 3, countyName: "Timiș" }]]),
  countyById: new Map([[3, { id: 3, name: "Timiș", slug: "timis" }]]),
} as unknown as Catalog;

test("a complete request is dispatchable", () => {
  const fields = { productId: 1, cityId: 7, countyId: 3, quantity: 200, buyerPhone: "+40722333444" };
  assert.deepEqual(missingFields(fields), []);
  assert.equal(isDispatchable(fields), true);
});

test("only product and location block dispatch", () => {
  // No quantity: worth asking about, but the request still sends.
  const noQuantity = { productId: 1, countyId: 3, buyerPhone: "+40722333444" };
  assert.deepEqual(blockingFields(noQuantity), []);
  assert.equal(isDispatchable(noQuantity), true);

  assert.deepEqual(blockingFields({ countyId: 3 }), ["product"]);
  assert.deepEqual(blockingFields({ productId: 1 }), ["location"]);
});

test("a county alone satisfies location", () => {
  assert.equal(blockingFields({ productId: 1, countyId: 3 }).length, 0);
});

test("a missing phone blocks dispatch but is never asked by voice", () => {
  const fields = { productId: 1, countyId: 3, quantity: 10 };
  assert.equal(isDispatchable(fields), false);
  assert.ok(missingFields(fields).includes("phone"));
  // Spoken digits are the worst STT failure case — the phone is typed.
  assert.equal(nextQuestion(fields, catalog), null);
});

test("asks for one thing at a time, most important first", () => {
  const empty = nextQuestion({}, catalog);
  assert.equal(empty?.field, "product");

  const hasProduct = nextQuestion({ productId: 1 }, catalog);
  assert.equal(hasProduct?.field, "location");
});

test("echoes back what was misheard so the buyer can correct it", () => {
  const q = nextQuestion({ rawProductText: "dragonfruit" }, catalog);
  assert.equal(q?.field, "product");
  assert.match(q!.question, /dragonfruit/);
});

test("names the product when asking how much", () => {
  const q = nextQuestion({ productId: 1, countyId: 3 }, catalog);
  assert.equal(q?.field, "quantity");
  assert.match(q!.question, /apples/i);
  assert.match(q!.question, /how many/i, "spoken aloud, so it has to be grammatical");
});
