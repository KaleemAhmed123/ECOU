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
import type { SendRequest, SendResult, SmsProvider } from "./provider.ts";
import { MockSmsProvider } from "./mock.ts";
import { TwilioSmsProvider } from "./twilio.ts";

export type { SendRequest, SendResult, SmsProvider } from "./provider.ts";
export { composeSms, segmentCount } from "./message.ts";

/**
 * Real message to the demo handset, mock for everyone else.
 *
 * The comparison is on digits only because DEMO_PHONE_NUMBER gets typed by hand
 * into a .env and a stray space or dash should not silently turn the live demo
 * into a mock run.
 */
class HybridSmsProvider implements SmsProvider {
  readonly name = "hybrid";

  private real: SmsProvider;
  private mock: SmsProvider;
  private demoDigits: string;

  constructor() {
    const demo = process.env.DEMO_PHONE_NUMBER?.trim();
    if (!demo) {
      throw new Error(
        "SMS_PROVIDER=hybrid needs DEMO_PHONE_NUMBER — that is the handset that rings " +
          "during the demo. Set it and reseed so the demo producer carries it.",
      );
    }
    this.real = new TwilioSmsProvider();
    this.mock = new MockSmsProvider();
    this.demoDigits = demo.replace(/\D/g, "");
  }

  send(request: SendRequest): Promise<SendResult> {
    const isDemo = request.to.replace(/\D/g, "") === this.demoDigits;
    return (isDemo ? this.real : this.mock).send(request);
  }
}

let provider: SmsProvider | null = null;

export function getSmsProvider(): SmsProvider {
  if (provider) return provider;

  switch ((process.env.SMS_PROVIDER || "mock").toLowerCase()) {
    case "twilio":
      provider = new TwilioSmsProvider();
      break;
    case "hybrid":
      provider = new HybridSmsProvider();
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
