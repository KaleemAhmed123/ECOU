import { test } from "node:test";
import assert from "node:assert/strict";
import { toCloudAddress, DEFAULT_API_VERSION } from "./whatsapp-cloud.ts";

// Meta wants bare digits. Twilio wants "whatsapp:+40...". Both providers are
// wired to the same DEMO_PHONE_NUMBER and the same producer rows, so the two
// address formats are one copy-paste apart and worth pinning.

test("the plus and any punctuation are stripped", () => {
  assert.equal(toCloudAddress("+916306026859"), "916306026859");
  assert.equal(toCloudAddress("+40 722 333 444"), "40722333444");
  assert.equal(toCloudAddress("  +1 (555) 675-1294  "), "15556751294");
});

test("a Twilio-shaped address survives being pasted in", () => {
  // Worth absorbing rather than reporting as unroutable: the two providers sit
  // side by side in .env and the whatsapp: scheme is easy to carry across.
  assert.equal(toCloudAddress("whatsapp:+916306026859"), "916306026859");
});

test("the API version is pinned, not floating", () => {
  // An unpinned "latest" is a silent breakage on a date nobody wrote down.
  assert.match(DEFAULT_API_VERSION, /^v\d+\.\d+$/);
});
