// SMS provider interface.
//
// Three implementations sit behind this, chosen by SMS_PROVIDER:
//
//   mock    nothing leaves the machine; every send is logged to the database
//   twilio  every matched producer gets a real message
//   hybrid  real message to DEMO_PHONE_NUMBER, mock for everyone else
//
// hybrid is the one that matters. A demo needs a phone to actually buzz in the
// room, but texting 76 seeded farmers who do not exist is both pointless and
// billable. So the seed plants a producer carrying the demo number in every demo
// city, that one send goes out for real, and the rest are logged.
//
// A provider never throws for a single failed recipient. One bad number must not
// abort the other seventy-five sends, so failures come back as a per-recipient
// result and land in SmsLog with the error text.

export type SendRequest = {
  to: string;
  body: string;
};

export type SendResult = {
  to: string;
  ok: boolean;
  /** Provider-side id — Twilio's message SID. */
  providerId?: string;
  error?: string;
  /** Which implementation actually handled it; "hybrid" reports the real one. */
  provider: string;
};

export interface SmsProvider {
  readonly name: string;
  send(request: SendRequest): Promise<SendResult>;
}
