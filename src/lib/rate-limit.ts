// Per-IP rate limiting, as SRS section 5 asks for.
//
// A caveat worth stating rather than burying, because it changes how the limit
// should be tuned: Romanian mobile networks put large numbers of subscribers
// behind carrier-grade NAT, so one address can legitimately be many buyers, and
// a hostile client on a phone can get a fresh address by toggling airplane mode.
// An IP limit here is a courtesy speed bump, not a security control.
//
// So this is set up as one of three layers, none of which is load-bearing alone:
//
//   per IP       this file          slows a naive script
//   per session  sms/index.ts       slows one browser
//   per day      sms/index.ts       the actual ceiling on the bill
//
// The store is an in-process Map. That is correct for a single-instance POC and
// wrong for a horizontally scaled deployment, where it becomes N times the limit
// — the swap is to Redis, and nothing outside this file needs to change.

const WINDOW_MS = 60 * 60 * 1000;

type Hit = { count: number; resetAt: number };

const buckets = new Map<string, Hit>();

function sweep(now: number): void {
  if (buckets.size < 1000) return;
  for (const [key, hit] of buckets) {
    if (hit.resetAt < now) buckets.delete(key);
  }
}

function limitFor(envVar: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[envVar] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * The caller's address.
 *
 * Next does not expose a request IP directly, so this reads the proxy headers.
 * They are trivially forgeable when the app is exposed without a proxy in
 * front, which is another reason the daily cap is the limit that matters.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    // Left-most entry is the original client; the rest are proxies.
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export type RateVerdict = { allowed: boolean; remaining: number; retryAfterSeconds: number };

/**
 * Count one dispatch attempt against an address.
 *
 * Only called once a request is otherwise valid, so a buyer who mistypes their
 * phone number three times has not spent their hour.
 */
export function checkDispatchRate(ip: string): RateVerdict {
  const max = limitFor("MAX_DISPATCHES_PER_IP_PER_HOUR", 3);
  const now = Date.now();
  sweep(now);

  const existing = buckets.get(ip);
  if (!existing || existing.resetAt < now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, remaining: max - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= max) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, remaining: max - existing.count, retryAfterSeconds: 0 };
}

/** Test seam, and the reset an operator wants after a demo run. */
export function resetRateLimits(): void {
  buckets.clear();
}
