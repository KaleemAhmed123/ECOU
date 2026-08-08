import { test } from "node:test";
import assert from "node:assert/strict";
import { en } from "./en.ts";
import { ro } from "./ro.ts";
import { fmt, plural, localeFromAcceptLanguage, getDictionary, isLocale } from "./index.ts";

// The compiler already enforces that ro.ts has every key en.ts does. What it
// cannot check is that the *placeholders* survived translation — a Romanian
// string that dropped its {count} type-checks perfectly and renders a sentence
// with a hole in it.
test("every translated string keeps the placeholders the English one has", () => {
  const placeholders = (value: string) =>
    [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  const walk = (left: unknown, right: unknown, path: string) => {
    if (typeof left === "string") {
      assert.ok(typeof right === "string", `${path} should be a string`);
      assert.deepEqual(
        placeholders(right as string),
        placeholders(left),
        `${path} has mismatched placeholders`,
      );
      return;
    }
    if (Array.isArray(left)) {
      assert.ok(Array.isArray(right), `${path} should be an array`);
      assert.equal((right as unknown[]).length, left.length, `${path} has the wrong length`);
      return;
    }
    if (left && typeof left === "object") {
      for (const [key, value] of Object.entries(left)) {
        walk(value, (right as Record<string, unknown>)?.[key], `${path}.${key}`);
      }
    }
  };

  walk(en, ro, "dict");
});

test("Romanian inserts 'de' where the grammar requires it", () => {
  // The rule reads the last two digits: 01-19 take the direct form, 00 and
  // 20-99 take "de". So it resets at 101 and applies again at 121.
  assert.equal(fmt("{count} produse", { count: 3 }, "ro"), "3 produse");
  assert.equal(fmt("{count} produse", { count: 19 }, "ro"), "19 produse");
  assert.equal(fmt("{count} produse", { count: 20 }, "ro"), "20 de produse");
  assert.equal(fmt("{count} produse", { count: 99 }, "ro"), "99 de produse");
  assert.equal(fmt("{count} produse", { count: 100 }, "ro"), "100 de produse");
  assert.equal(fmt("{count} produse", { count: 101 }, "ro"), "101 produse");
  assert.equal(fmt("{count} produse", { count: 119 }, "ro"), "119 produse");
  assert.equal(fmt("{count} produse", { count: 121 }, "ro"), "121 de produse");
  // Zero is written plainly — "0 de produse" is not something anyone says.
  assert.equal(fmt("{count} produse", { count: 0 }, "ro"), "0 produse");
});

test("English never inserts anything", () => {
  assert.equal(fmt("{count} products", { count: 20 }, "en"), "20 products");
});

test("only the count placeholder gets the 'de' treatment", () => {
  assert.equal(fmt("{total} produse", { total: 20 }, "ro"), "20 produse");
});

test("an unknown placeholder is left visible rather than blanked", () => {
  assert.equal(fmt("hello {name}", {}, "en"), "hello {name}");
});

test("plural picks the singular only for exactly one", () => {
  assert.equal(plural("en", 1, "{count} producer", "{count} producers"), "1 producer");
  assert.equal(plural("en", 0, "{count} producer", "{count} producers"), "0 producers");
  assert.equal(plural("ro", 1, "{count} producător", "{count} producători"), "1 producător");
  assert.equal(
    plural("ro", 25, "{count} producător", "{count} producători"),
    "25 de producători",
  );
});

test("Accept-Language picks Romanian ahead of English when it is listed first", () => {
  assert.equal(localeFromAcceptLanguage("ro-RO,ro;q=0.9,en;q=0.8"), "ro");
  assert.equal(localeFromAcceptLanguage("en-GB,en;q=0.9"), "en");
  assert.equal(localeFromAcceptLanguage("fr-FR,fr;q=0.9"), null);
  assert.equal(localeFromAcceptLanguage(null), null);
});

test("an unknown locale falls back rather than returning undefined strings", () => {
  assert.equal(isLocale("de"), false);
  assert.ok(getDictionary("de" as never).common.appName);
});
