// The spam gate in front of the SMS budget.
//
// The SRS asks for a CAPTCHA, and the reason is entirely concrete: the buyer
// flow has no login by design, so an open /api/dispatch is a button that spends
// real money on someone else's Twilio bill. This is the cheapest thing that
// actually raises the cost of scripting it.
//
// It is a self-contained arithmetic challenge rather than reCAPTCHA or hCaptcha,
// for two reasons: no third-party keys to provision before a demo, and no
// request leaving the machine. That is a deliberate trade — a determined
// attacker with an LLM solves this trivially. It is a speed bump in front of a
// spend limit, not an identity check, and the daily cap in src/lib/sms/index.ts
// is what actually bounds the damage. Production wants a real provider here.
//
// How the token works, and why the answer is not in it:
//
//   payload   = base64url({ q, e, n })      the question, expiry and a nonce
//   signature = HMAC(payload + ":" + correctAnswer)
//   token     = payload + "." + signature
//
// Verification recomputes the HMAC using the answer the *buyer* submitted and
// compares. A correct answer reproduces the signature; a wrong one cannot. The
// server therefore never has to store the answer, and the client never receives
// it — the payload is readable, but it only contains the question, which the
// buyer can see anyway.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Locale } from "./i18n/index.ts";

/** Long enough to read a form, short enough that a harvested token is useless. */
const TTL_MS = 10 * 60 * 1000;

/**
 * Whether the sum is asked at all.
 *
 * Off by default. This is a POC demoed to a client, and a maths question between
 * a buyer and the send button is friction in the one moment the demo is trying
 * to look effortless — the client's own reaction is the point, not our spam
 * posture. The real cost ceiling was never this anyway: MAX_SMS_PER_DAY and the
 * per-session cap in src/lib/sms/index.ts are what actually bound the bill, and
 * they stay on.
 *
 * Everything below still works and is still tested; only the asking is skipped.
 * `ENABLE_CAPTCHA=true` turns it back on with no code change.
 *
 * Production must turn it on, or replace it with a real provider. An endpoint
 * that spends money on SMS with no login and no challenge in front of it is a
 * button anyone can hold down.
 */
export function isChallengeEnabled(): boolean {
  return (process.env.ENABLE_CAPTCHA || "").trim().toLowerCase() === "true";
}

const WORDS: Record<Locale, string[]> = {
  en: [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
    "seventeen", "eighteen",
  ],
  ro: [
    "zero", "unu", "doi", "trei", "patru", "cinci", "șase", "șapte", "opt", "nouă",
    "zece", "unsprezece", "doisprezece", "treisprezece", "paisprezece",
    "cincisprezece", "șaisprezece", "șaptesprezece", "optsprezece",
  ],
};

const PLUS: Record<Locale, string> = { en: "plus", ro: "plus" };
const MINUS: Record<Locale, string> = { en: "minus", ro: "minus" };

/**
 * State that must be shared by every copy of this module in the process.
 *
 * Next bundles the same file into more than one module graph — server
 * components are compiled separately from route handlers — so a plain
 * module-level `let` is *not* one value per process, it is one per graph. That
 * broke this in the worst possible way: the page minted a challenge with the
 * server-component copy's key and /api/dispatch verified it with the route
 * handler's, so every buyer who answered the first sum correctly was told they
 * were wrong. Only clicking "new sum" worked, because that fetch lands in the
 * same graph as the dispatch.
 *
 * globalThis is the one scope both graphs genuinely share. It is the same
 * reason src/lib/prisma.ts pins its client there.
 */
const shared = globalThis as unknown as {
  ecouChallengeSecret?: string;
  ecouChallengeSpent?: Map<string, number>;
};

/**
 * A per-process secret when none is configured.
 *
 * Restarting invalidates outstanding challenges, which in development means a
 * half-filled form asks for a new sum. That is a better failure than a fixed
 * fallback constant, which would be a signing key published in the repository.
 *
 * It is still only good for a single process. Anything that runs more than one
 * — `next start` with workers, or serverless, where the render and the dispatch
 * are separate invocations — must set CAPTCHA_SECRET or this breaks again in a
 * way that looks exactly like a buyer failing arithmetic.
 */
function secret(): string {
  const configured = process.env.CAPTCHA_SECRET?.trim();
  if (configured) return configured;

  if (!shared.ecouChallengeSecret) {
    shared.ecouChallengeSecret = randomBytes(32).toString("hex");
    console.warn(
      "[challenge] CAPTCHA_SECRET is not set, so verification uses a key that lives " +
        "only in this process. Fine for local development; set it before deploying " +
        "anywhere that runs more than one instance.",
    );
  }
  return shared.ecouChallengeSecret;
}

function sign(payload: string, answer: string): string {
  return createHmac("sha256", secret()).update(`${payload}:${answer}`).digest("base64url");
}

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Tokens already spent.
 *
 * In-memory, so it resets on deploy and is per-instance — which is the honest
 * limit of a POC and is written down rather than pretended away. It closes the
 * obvious hole (solve once, replay the same token a thousand times) without
 * adding a Redis dependency to a demo.
 *
 * On globalThis for the same reason as the secret: a module-level Map would be
 * one per bundle, so a token spent in one graph would still be fresh in the
 * other and the replay guard would be worth half of what it looks worth.
 */
const spent: Map<string, number> = (shared.ecouChallengeSpent ??= new Map());

function sweep(now: number): void {
  if (spent.size < 500) return;
  for (const [token, expiry] of spent) {
    if (expiry < now) spent.delete(token);
  }
}

export type Challenge = { token: string; question: string };

/** A fresh sum, phrased in words in the buyer's language. */
export function createChallenge(locale: Locale): Challenge {
  const words = WORDS[locale] ?? WORDS.en;

  const a = 2 + Math.floor(Math.random() * 8); // 2-9
  const b = 1 + Math.floor(Math.random() * (a - 1)); // 1..a-1, so minus never goes negative
  const add = Math.random() < 0.5;

  const answer = add ? a + b : a - b;
  const operator = add ? PLUS[locale] ?? PLUS.en : MINUS[locale] ?? MINUS.en;
  const question = `${words[a]} ${operator} ${words[b]}`;

  const payload = Buffer.from(
    JSON.stringify({ q: question, e: Date.now() + TTL_MS, n: randomBytes(6).toString("base64url") }),
  ).toString("base64url");

  return { token: `${payload}.${sign(payload, String(answer))}`, question };
}

export type ChallengeResult = { ok: true } | { ok: false; reason: "wrong" | "expired" };

/**
 * Check an answer against a token.
 *
 * An expired or replayed token is reported separately from a wrong answer,
 * because the buyer's next move differs: one means "type it again", the other
 * means "here is a new sum".
 */
export function verifyChallenge(
  token: string | null | undefined,
  answer: string | null | undefined,
): ChallengeResult {
  if (!token || !answer) return { ok: false, reason: "wrong" };

  const split = token.lastIndexOf(".");
  if (split <= 0) return { ok: false, reason: "wrong" };

  const payload = token.slice(0, split);
  const signature = token.slice(split + 1);

  let expiry: number;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    expiry = typeof decoded?.e === "number" ? decoded.e : 0;
  } catch {
    return { ok: false, reason: "wrong" };
  }

  const now = Date.now();
  if (expiry < now) return { ok: false, reason: "expired" };
  if (spent.has(token)) return { ok: false, reason: "expired" };

  // Normalised so "07" and " 7 " both pass — the buyer answered correctly.
  const normalized = String(Number(String(answer).trim()));
  if (!equal(sign(payload, normalized), signature)) return { ok: false, reason: "wrong" };

  sweep(now);
  spent.set(token, expiry);
  return { ok: true };
}
