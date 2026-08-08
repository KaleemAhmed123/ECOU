// Message provider interface.
//
// Chosen by SMS_PROVIDER:
//
//   mock             nothing leaves the machine; every send is logged to the database
//   twilio           real SMS to every matched producer
//   whatsapp         real WhatsApp message to every matched producer
//   hybrid           real SMS to DEMO_PHONE_NUMBER, mock for everyone else
//   hybrid-whatsapp  real WhatsApp to DEMO_PHONE_NUMBER, mock for everyone else
//
// The hybrid pair is what matters. A demo needs a phone to actually buzz in the
// room, but messaging 132 seeded farmers who do not exist is both pointless and
// billable. So the seed plants a producer carrying each demo number in every
// demo city, those sends go out for real, and the rest are logged.
//
// WhatsApp exists because a Twilio *trial* account cannot send a custom SMS body
// at all — see the note at the top of twilio.ts. It is the only free way to get
// this app's real message onto a real handset.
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
