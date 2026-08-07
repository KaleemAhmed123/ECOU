// Admin gate.
//
// One shared password from the environment, which is what the SRS asks for and
// all a POC warrants — there are no admin accounts to have roles between.
//
// The cookie holds a hash of the password rather than the password itself, so a
// stolen cookie does not hand over the credential, and it is invalidated
// automatically whenever ADMIN_PASSWORD changes. That is the whole of the
// security model: it keeps an admin page off the public internet during a demo,
// and it is not a substitute for real auth in production.

import { createHash, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "ecou_admin";

function tokenFor(password: string): string {
  return createHash("sha256").update(`ecou:${password}`).digest("hex");
}

export function expectedToken(): string | null {
  const password = process.env.ADMIN_PASSWORD;
  // An unset password locks the page rather than opening it. A blank env var is
  // far likelier to be an oversight than an intent to publish the admin panel.
  if (!password || password === "change-me") return null;
  return tokenFor(password);
}

/** Constant-time, so the comparison cannot be probed a byte at a time. */
function matches(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function isValidPassword(password: string): boolean {
  const expected = expectedToken();
  return expected !== null && matches(tokenFor(password), expected);
}

export function isValidToken(token: string | undefined): boolean {
  const expected = expectedToken();
  return expected !== null && typeof token === "string" && matches(token, expected);
}

export function tokenForPassword(password: string): string {
  return tokenFor(password);
}
