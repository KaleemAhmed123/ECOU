// Real sending, via Twilio.
//
// Trial accounts only deliver to numbers you have verified in the console, and
// they prepend "Sent from your Twilio trial account" to the body — worth knowing
// before a client demo, because it eats into the 160-character segment.
//
// Delivery to India (+91) is the known risk on this project: TRAI's DLT rules
// mean A2P traffic from an international long code is routinely filtered by
// Indian carriers, and it fails *silently* — Twilio reports the message
// accepted and it never arrives. Test the real route early. If it does not
// land, the fallback is Twilio's WhatsApp sandbox, which reaches India reliably
// and slots in behind this same interface.

import twilio from "twilio";
import type { SendRequest, SendResult, SmsProvider } from "./provider.ts";

export class TwilioSmsProvider implements SmsProvider {
  readonly name = "twilio";

  private client: ReturnType<typeof twilio>;
  private from: string;

  constructor() {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM_NUMBER;

    if (!sid || !token || !from) {
      throw new Error(
        "SMS_PROVIDER is set to a real sender but TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN " +
          "or TWILIO_FROM_NUMBER is missing. See .env.example.",
      );
    }

    this.client = twilio(sid, token);
    this.from = from;
  }

  async send(request: SendRequest): Promise<SendResult> {
    try {
      const message = await this.client.messages.create({
        to: request.to,
        from: this.from,
        body: request.body,
      });
      return { to: request.to, ok: true, providerId: message.sid, provider: this.name };
    } catch (err) {
      // Never rethrow: one unreachable number must not abort the rest of the
      // batch. The error text goes into SmsLog so admin can see what happened.
      const error = err instanceof Error ? err.message : String(err);
      console.error(`[sms:twilio] failed for ${request.to}: ${error}`);
      return { to: request.to, ok: false, error, provider: this.name };
    }
  }
}
