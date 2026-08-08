// Real sending, via Twilio — over SMS or over WhatsApp.
//
// One class for both, because the difference really is only two things: which
// sender the message leaves from, and an address prefix. Splitting it into two
// classes would have duplicated the error handling that matters more than
// either.
//
// Why WhatsApp exists here at all: a Twilio **trial account cannot send a custom
// message body over SMS**. It refuses anything that is not one of Twilio's
// predefined templates —
//
//   Invalid template name. Trial accounts can only use predefined SMS templates.
//
// — and every message this app sends is custom by definition. The console's
// "try it out" wizard works only because it sends a canned template, which makes
// the route look healthy right up until the app uses it. The WhatsApp sandbox
// has no such restriction: once a phone has joined it, freeform messages are
// allowed, and they reach India reliably, which plain SMS from an international
// long code does not.
//
// The sandbox's own limit, stated plainly: every recipient must first send the
// join code from their own WhatsApp. Fine for a demo where two known handsets
// ring. Useless for 132 real Romanian farmers — that needs either an upgraded
// Twilio account for SMS, or the paid WhatsApp Business API.

import twilio from "twilio";
import type { SendRequest, SendResult, SmsProvider } from "./provider.ts";

export type Channel = "sms" | "whatsapp";

/**
 * Twilio's *classic* shared WhatsApp sandbox sender.
 *
 * Exported for documentation, deliberately not used as a default. Newer Twilio
 * accounts run the WhatsApp sandbox from the account's own trial number
 * instead, and picking the wrong one fails in the least helpful way available:
 * "ContentSid Required", because the 24-hour conversation window belongs to a
 * (business number, user number) pair and there is no window with a sender the
 * user never messaged. Read the sender off the console rather than assuming.
 */
export const WHATSAPP_SANDBOX_FROM = "+14155238886";

/**
 * WhatsApp addresses are the E.164 number behind a `whatsapp:` scheme. Applied
 * to both ends — a bare number on either side is rejected by the API.
 *
 * Idempotent, so a `TWILIO_WHATSAPP_FROM` copied out of Twilio's docs already
 * carrying the prefix works exactly as well as a bare number.
 */
export function toChannelAddress(number: string, channel: Channel): string {
  const bare = number.trim().replace(/^whatsapp:/i, "");
  return channel === "whatsapp" ? `whatsapp:${bare}` : bare;
}

export class TwilioSmsProvider implements SmsProvider {
  readonly name: string;

  private client: ReturnType<typeof twilio>;
  private from: string;
  private channel: Channel;

  constructor(channel: Channel = "sms") {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;

    const from =
      channel === "whatsapp"
        ? process.env.TWILIO_WHATSAPP_FROM?.trim()
        : process.env.TWILIO_FROM_NUMBER?.trim();

    if (!sid || !token || !from) {
      const sender = channel === "whatsapp" ? "TWILIO_WHATSAPP_FROM" : "TWILIO_FROM_NUMBER";
      throw new Error(
        `SMS_PROVIDER is set to send real ${channel} messages but TWILIO_ACCOUNT_SID, ` +
          `TWILIO_AUTH_TOKEN or ${sender} is missing. ` +
          (channel === "whatsapp"
            ? "Copy the sender shown under Console → Messaging → Try it out → Send a " +
              "WhatsApp message; on newer accounts it is your own trial number, not the " +
              `shared sandbox ${WHATSAPP_SANDBOX_FROM}.`
            : "See .env.example."),
      );
    }

    this.channel = channel;
    this.name = channel === "whatsapp" ? "whatsapp" : "twilio";
    this.client = twilio(sid, token);
    this.from = toChannelAddress(from, channel);
  }

  async send(request: SendRequest): Promise<SendResult> {
    try {
      const message = await this.client.messages.create({
        to: toChannelAddress(request.to, this.channel),
        from: this.from,
        body: request.body,
      });
      return { to: request.to, ok: true, providerId: message.sid, provider: this.name };
    } catch (err) {
      // Never rethrow: one unreachable number must not abort the rest of the
      // batch. The error text goes into SmsLog so admin can see what happened.
      //
      // Two WhatsApp errors are worth recognising on sight, because neither
      // says what it means:
      //
      //   "ContentSid Required"     there is no open conversation with that
      //                             number, so WhatsApp will only accept an
      //                             approved template. Sending the sandbox join
      //                             code from the handset opens a 24-hour window
      //                             in which freeform messages like ours are
      //                             allowed. This is what an un-joined phone
      //                             looks like, and what a joined phone looks
      //                             like again a day later.
      //
      //   63015 / "not opted in"    same cause, different phrasing.
      //
      // Neither is a credentials problem. An auth failure is 20003.
      const error = err instanceof Error ? err.message : String(err);
      console.error(`[sms:${this.name}] failed for ${request.to}: ${error}`);
      return { to: request.to, ok: false, error, provider: this.name };
    }
  }
}
