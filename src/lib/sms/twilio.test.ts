import { test } from "node:test";
import assert from "node:assert/strict";
import { toChannelAddress, WHATSAPP_SANDBOX_FROM } from "./twilio.ts";

// The whole difference between an SMS send and a WhatsApp send is this string.
// Get it wrong and Twilio rejects every message with an opaque error, so it is
// worth pinning rather than trusting to a template literal read once.

test("SMS addresses are left exactly as they are", () => {
  assert.equal(toChannelAddress("+40722333444", "sms"), "+40722333444");
  assert.equal(toChannelAddress("  +40722333444  ", "sms"), "+40722333444");
});

test("WhatsApp addresses carry the scheme on both ends", () => {
  assert.equal(toChannelAddress("+916306026859", "whatsapp"), "whatsapp:+916306026859");
  assert.equal(toChannelAddress(WHATSAPP_SANDBOX_FROM, "whatsapp"), "whatsapp:+14155238886");
});

test("the prefix is never applied twice", () => {
  // Twilio's own docs write the sandbox sender with the scheme already on it,
  // so a copy-paste into .env must not become whatsapp:whatsapp:+1…
  assert.equal(toChannelAddress("whatsapp:+14155238886", "whatsapp"), "whatsapp:+14155238886");
  assert.equal(toChannelAddress("WhatsApp:+14155238886", "whatsapp"), "whatsapp:+14155238886");
});

test("switching a WhatsApp-shaped number back to SMS strips the scheme", () => {
  assert.equal(toChannelAddress("whatsapp:+916306026859", "sms"), "+916306026859");
});
