// Choosing a provider, and the caps that sit in front of it.
//
// Two limits, both enforced here rather than in the route, so there is no path
// to a send that skips them:
//
//   MAX_DISPATCHES_PER_SESSION  how many times one browser can dispatch
//   MAX_SMS_PER_DAY             total messages across everyone, per day
//
// The SRS asked for a CAPTCHA plus 3 dispatches per IP per hour. IP limits are
// close to useless on Romanian mobile networks — CGNAT puts thousands of
// subscribers behind one address, so the limit either blocks real buyers or
// catches nobody. The daily ceiling is the one that actually protects the bill.
// Production still needs the CAPTCHA and buyer phone verification; that is
// recorded in docs/DEVIATIONS.md.

import { prisma } from "../prisma.ts";
import { configuredDemoPhones, matchesAnyPhone } from "../phone.ts";
import type { SendRequest, SendResult, SmsProvider } from "./provider.ts";
import { MockSmsProvider } from "./mock.ts";
import { TwilioSmsProvider, type Channel } from "./twilio.ts";

export type { SendRequest, SendResult, SmsProvider } from "./provider.ts";
export { composeSms, segmentCount, smsLocale } from "./message.ts";

/**
 * Real messages to the demo handsets, mock for everyone else.
 *
 * DEMO_PHONE_NUMBER may name several numbers, comma separated — the presenter's
 * phone and the client's, so both buzz in the room. Whether a number is on that
 * list is decided by `matchesAnyPhone`, the same function the admin form uses to
 * decide what may be saved. Sharing it is the point: if the two ever disagreed,
 * a producer the form happily accepted would quietly receive a mock in the
 * middle of a live demo, and nothing on screen would say so.
 */
class HybridSmsProvider implements SmsProvider {
  readonly name = "hybrid";

  private real: SmsProvider;
  private mock: SmsProvider;
  private demoPhones: string[];

  constructor(channel: Channel = "sms") {
    this.demoPhones = configuredDemoPhones();
    if (!this.demoPhones.length) {
      throw new Error(
        `SMS_PROVIDER=hybrid needs DEMO_PHONE_NUMBER — those are the handsets that ring ` +
          `during the demo. Set it and reseed, or add a producer carrying one in /admin.`,
      );
    }
    this.real = new TwilioSmsProvider(channel);
    this.mock = new MockSmsProvider();
  }

  send(request: SendRequest): Promise<SendResult> {
    const isDemo = matchesAnyPhone(request.to, this.demoPhones);
    return (isDemo ? this.real : this.mock).send(request);
  }
}

let provider: SmsProvider | null = null;

export function getSmsProvider(): SmsProvider {
  if (provider) return provider;

  // Spelled out rather than composed from two settings. "hybrid-whatsapp" says
  // exactly what will happen; a SMS_PROVIDER plus a separate SMS_CHANNEL would
  // let the two drift into a combination nobody meant to configure.
  switch ((process.env.SMS_PROVIDER || "mock").toLowerCase().trim()) {
    case "twilio":
      provider = new TwilioSmsProvider("sms");
      break;
    case "whatsapp":
      provider = new TwilioSmsProvider("whatsapp");
      break;
    case "hybrid":
      provider = new HybridSmsProvider("sms");
      break;
    case "hybrid-whatsapp":
      provider = new HybridSmsProvider("whatsapp");
      break;
    default:
      provider = new MockSmsProvider();
  }
  return provider;
}

/** Test seam — the provider is cached, and tests need to change SMS_PROVIDER. */
export function resetSmsProvider(): void {
  provider = null;
}

const int = (value: string | undefined, fallback: number) => {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export type CapCheck = { allowed: boolean; reason?: string };

export async function checkCaps(sessionId: string | null, recipients: number): Promise<CapCheck> {
  const maxPerSession = int(process.env.MAX_DISPATCHES_PER_SESSION, 5);
  const maxPerDay = int(process.env.MAX_SMS_PER_DAY, 200);

  const since = new Date();
  since.setHours(0, 0, 0, 0);

  const sentToday = await prisma.smsLog.count({ where: { createdAt: { gte: since } } });
  if (sentToday + recipients > maxPerDay) {
    return {
      allowed: false,
      reason: `Daily SMS limit reached (${sentToday}/${maxPerDay}). This resets at midnight.`,
    };
  }

  if (sessionId) {
    const dispatches = await prisma.buyerRequest.count({
      where: { sessionId, status: "DISPATCHED" },
    });
    if (dispatches >= maxPerSession) {
      return {
        allowed: false,
        reason: `You have sent ${dispatches} requests already. That is the limit for this session.`,
      };
    }
  }

  return { allowed: true };
}

export type DispatchTarget = {
  producerId: number;
  phone: string;
};

export type DispatchOutcome = {
  sent: number;
  failed: number;
  results: SendResult[];
};

/**
 * Send one body to every matched producer and write an SmsLog row for each.
 *
 * Sequential, not Promise.all: a demo dispatch is under a hundred messages, and
 * Twilio rate-limits a trial long code hard enough that a parallel burst comes
 * back as a wall of 429s. Slower and complete beats fast and half-sent.
 */
export async function dispatch(
  requestId: string,
  targets: DispatchTarget[],
  body: string,
): Promise<DispatchOutcome> {
  const smsProvider = getSmsProvider();
  const results: SendResult[] = [];

  for (const target of targets) {
    const result = await smsProvider.send({ to: target.phone, body });
    results.push(result);

    await prisma.smsLog.create({
      data: {
        requestId,
        producerId: target.producerId,
        toPhone: target.phone,
        body,
        provider: result.provider,
        status: result.ok ? "SENT" : "FAILED",
        providerId: result.providerId ?? null,
        error: result.error ?? null,
      },
    });
  }

  return {
    sent: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  };
}
