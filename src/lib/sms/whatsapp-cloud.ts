// Real sending over WhatsApp, via Meta's own Cloud API — no Twilio in between.
//
// Why this exists next to twilio.ts: a Twilio *trial* account cannot send this
// app's message on either channel. SMS refuses anything that is not one of
// Twilio's canned templates, and WhatsApp answers "ContentSid Required" even
// with the conversation window seconds old. Both are business rules, not
// credentials, and the only way past them is money.
//
// Meta's Cloud API has no trial-template rule. A test business number is issued
// free, needs no business verification, and will send an arbitrary body to any
// of five recipient numbers you verify by OTP. That is exactly the shape of a
// demo: two known handsets ring, nothing is billed.
//
// The one real constraint, and it is not negotiable: a free-form message is only
// allowed inside the **24-hour customer service window**, which opens when the
// recipient messages the business number and closes 24 hours after their last
// message. Outside it, WhatsApp accepts approved templates only. Structurally
// the same rule as Twilio's sandbox join code — the handset has to say something
// first. Before a demo, message the test number from every phone that must ring.
//
// India delivery is fine here and does not touch DLT. That regime governs A2P
// SMS over carrier networks; WhatsApp is OTT and rides the data connection, so a
// +91 handset receives this the same way a +40 one does.
//
// Production later is the same API with a real business number in place of the
// test one — which is also why this beats a reseller's sandbox. The client's
// spec names Infobip; Infobip is a BSP reselling this same platform, so honouring
// that is a provider file, not a rewrite.

import type { SendRequest, SendResult, SmsProvider } from "./provider.ts";

/**
 * Graph API version, pinned rather than floating.
 *
 * Meta keeps each version callable for roughly two years and changes behaviour
 * between them, so an unpinned "latest" is a silent breakage waiting for a date
 * nobody wrote down. Override with WHATSAPP_API_VERSION when moving forward
 * deliberately.
 */
export const DEFAULT_API_VERSION = "v26.0";

/**
 * Meta wants the recipient as digits with a country code and no punctuation —
 * its own samples read `"to": "16505551234"`.
 *
 * Stripping every non-digit rather than just the `+` is deliberate: it also
 * absorbs a `whatsapp:`-prefixed value pasted over from the Twilio settings,
 * which is a mistake worth surviving rather than reporting as an unroutable
 * number. Numbers reaching here are already E.164 from `normalizePhone`, so
 * there is no country code to guess.
 */
export function toCloudAddress(number: string): string {
  return number.replace(/\D/g, "");
}

type CloudSuccess = {
  messages?: { id?: string }[];
};

type CloudError = {
  error?: {
    message?: string;
    code?: number;
    error_data?: { details?: string };
  };
};

/**
 * Turn Meta's error envelope into one line worth storing in SmsLog.
 *
 * `error_data.details` is the sentence written for a human and it is the one
 * that names the fix; `error.message` is the same fault stated as a code. Both
 * go in, because the code is what is searchable and the details are what is
 * readable.
 */
function describeError(payload: CloudError, status: number): string {
  const error = payload.error;
  if (!error) return `HTTP ${status}`;

  // De-duplicate: on some faults Meta puts the identical string in both fields.
  const unique = [
    ...new Set([error.message, error.error_data?.details].filter((part): part is string => !!part)),
  ];
  return unique.length ? unique.join(" — ") : `HTTP ${status} (code ${error.code ?? "?"})`;
}

export class WhatsAppCloudProvider implements SmsProvider {
  readonly name = "meta-whatsapp";

  private endpoint: string;
  private token: string;

  constructor() {
    const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

    if (!token || !phoneNumberId) {
      throw new Error(
        "SMS_PROVIDER is set to send real WhatsApp messages through Meta but " +
          "WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID is missing. Both are on " +
          "the app's WhatsApp → Basic setup → Step 1. Try it out page. Note the phone " +
          "number ID is the ~15-digit number printed beside the test number, not the " +
          "test number itself.",
      );
    }

    const version = process.env.WHATSAPP_API_VERSION?.trim() || DEFAULT_API_VERSION;
    this.endpoint = `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;
    this.token = token;
  }

  async send(request: SendRequest): Promise<SendResult> {
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toCloudAddress(request.to),
          type: "text",
          // preview_url off on purpose. With includeWhatsapp the body carries a
          // wa.me link, and letting WhatsApp expand it into a link card pushes
          // the buyer's phone number off a lock screen — the one thing the
          // farmer has to see.
          text: { preview_url: false, body: request.body },
        }),
        // Raw fetch has no timeout of its own, and dispatch sends sequentially
        // so one socket left hanging stalls every producer behind it.
        signal: AbortSignal.timeout(15_000),
      });

      const payload: unknown = await response.json().catch(() => ({}));

      if (!response.ok) {
        // Four faults are worth recognising on sight, because none of them says
        // what it means:
        //
        //   131047  the 24-hour service window has closed. Free-form is refused
        //           and only a template would go through. The handset has to
        //           message the test number again. This is what a demo looks
        //           like the morning after it was rehearsed.
        //
        //   131030  the recipient is not on the test number's allowed list. Add
        //           and OTP-verify it under Manage phone number list. Reads like
        //           a blocked number; it is a console setting.
        //
        //   131026  undeliverable, cause withheld for privacy — not on WhatsApp,
        //           blocked us, or has not accepted Meta's terms.
        //
        //   190     token expired. The one Step 1 hands out lasts 24 hours, so
        //           this is the expected failure of a route that worked
        //           yesterday. A System User token is the fix.
        //
        // None of these is a wrong-secret problem, and none should abort the
        // batch.
        const error = describeError(payload as CloudError, response.status);
        console.error(`[sms:${this.name}] failed for ${request.to}: ${error}`);
        return { to: request.to, ok: false, error, provider: this.name };
      }

      // Meta returns "accepted", meaning queued for delivery, not delivered.
      // The wamid is the handle a delivery webhook would later refer to, so it
      // is worth keeping even though this app has no webhook.
      const id = (payload as CloudSuccess).messages?.[0]?.id;
      // Mirror the mock provider's line so a real run is legible in the same
      // dev output. "accepted" not "delivered" — that is all Meta promises here
      // without a webhook.
      console.log(`[sms:${this.name}] → ${request.to}  accepted${id ? ` (wamid ${id})` : ""}`);
      return { to: request.to, ok: true, providerId: id, provider: this.name };
    } catch (err) {
      // A network fault or the 15s timeout. Same contract as every other
      // provider: one unreachable recipient must not cost the other seventy-five
      // their message, so this comes back as a result and lands in SmsLog.
      const error = err instanceof Error ? err.message : String(err);
      console.error(`[sms:${this.name}] failed for ${request.to}: ${error}`);
      return { to: request.to, ok: false, error, provider: this.name };
    }
  }
}
