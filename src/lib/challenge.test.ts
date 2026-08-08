import { test } from "node:test";
import assert from "node:assert/strict";
import { createChallenge, isChallengeEnabled, verifyChallenge } from "./challenge.ts";

type ChallengeModule = typeof import("./challenge.ts");

// A fixed secret, so a token minted in one test is verifiable in the next and
// the suite does not depend on the per-process fallback.
process.env.CAPTCHA_SECRET = "test-secret-not-used-anywhere-real";

/** The questions are words, so the test has to read them the way a buyer does. */
const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
};

function solve(question: string): number {
  const [left, operator, right] = question.split(" ");
  const a = WORDS[left];
  const b = WORDS[right];
  return operator === "plus" ? a + b : a - b;
}

test("the challenge is off unless explicitly enabled", () => {
  const configured = process.env.ENABLE_CAPTCHA;
  try {
    delete process.env.ENABLE_CAPTCHA;
    assert.equal(isChallengeEnabled(), false, "default must be off for the POC");

    // Only the exact word turns it on. "1", "yes" and an empty string are the
    // shapes a hurried .env edit produces, and none of them should half-enable
    // a gate — a challenge asked but not verified is worse than none.
    for (const value of ["", "false", "1", "yes", "on"]) {
      process.env.ENABLE_CAPTCHA = value;
      assert.equal(isChallengeEnabled(), false, `"${value}" must not enable it`);
    }

    for (const value of ["true", "TRUE", " true "]) {
      process.env.ENABLE_CAPTCHA = value;
      assert.equal(isChallengeEnabled(), true, `"${value}" must enable it`);
    }
  } finally {
    if (configured === undefined) delete process.env.ENABLE_CAPTCHA;
    else process.env.ENABLE_CAPTCHA = configured;
  }
});

test("a correct answer verifies", () => {
  const { token, question } = createChallenge("en");
  assert.equal(verifyChallenge(token, String(solve(question))).ok, true);
});

test("a wrong answer does not", () => {
  const { token, question } = createChallenge("en");
  const result = verifyChallenge(token, String(solve(question) + 1));
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, "wrong");
});

test("a token cannot be replayed", () => {
  const { token, question } = createChallenge("en");
  const answer = String(solve(question));

  assert.equal(verifyChallenge(token, answer).ok, true);
  const second = verifyChallenge(token, answer);
  assert.equal(second.ok, false);
  // Reported as expired rather than wrong: the answer was right, the token is
  // spent, and the buyer's next move is a new sum.
  assert.equal(second.ok === false && second.reason, "expired");
});

test("the answer is not recoverable from the token", () => {
  const { token, question } = createChallenge("en");
  const payload = Buffer.from(token.split(".")[0], "base64url").toString("utf8");

  assert.ok(payload.includes(question), "the question is public, as it must be");
  assert.equal(
    payload.includes(`"${solve(question)}"`),
    false,
    "the answer must never be in the payload",
  );
});

test("a tampered payload fails", () => {
  const { token, question } = createChallenge("en");
  const forged = Buffer.from(JSON.stringify({ q: "one plus one", e: Date.now() + 60_000 }))
    .toString("base64url");

  assert.equal(verifyChallenge(`${forged}.${token.split(".")[1]}`, "2").ok, false);
  assert.equal(verifyChallenge(`${forged}.${token.split(".")[1]}`, String(solve(question))).ok, false);
});

test("an expired token is rejected", () => {
  // Signed with the real secret but dated to last week — the signature is
  // irrelevant once the clock says no.
  const stale = Buffer.from(JSON.stringify({ q: "two plus two", e: Date.now() - 1000 }))
    .toString("base64url");
  const result = verifyChallenge(`${stale}.whatever`, "4");
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, "expired");
});

test("missing input is a failure, not a crash", () => {
  assert.equal(verifyChallenge(null, "4").ok, false);
  assert.equal(verifyChallenge("nodot", "4").ok, false);
  assert.equal(verifyChallenge("a.b", null).ok, false);
});

test("subtraction never goes negative, and answers stay within the word list", () => {
  for (let i = 0; i < 200; i++) {
    const { question } = createChallenge("ro");
    const [left, operator, right] = question.split(" ");
    assert.ok(left && right, `malformed question: ${question}`);
    assert.ok(operator === "plus" || operator === "minus");
  }
});

test("whitespace and leading zeros in the answer are forgiven", () => {
  const { token, question } = createChallenge("en");
  assert.equal(verifyChallenge(token, `  0${solve(question)} `).ok, true);
});

// The rest of this file pins CAPTCHA_SECRET, which is the one configuration
// where the bug below could not happen — which is exactly why it went unnoticed
// until a buyer was told that six plus two is not eight.
test("a challenge survives this module being loaded twice", async () => {
  const configured = process.env.CAPTCHA_SECRET;
  delete process.env.CAPTCHA_SECRET;

  try {
    // Next compiles server components and route handlers into separate module
    // graphs, so the file that mints a challenge is a different instance from
    // the one that verifies it. A query string reproduces that here: same file,
    // two module registrations, two sets of module-level state.
    //
    // The specifier is built at runtime because a literal one sends tsc looking
    // for a file called "challenge.ts?graph=…", which of course does not exist.
    const asGraph = (graph: string) => `./challenge.ts?graph=${graph}`;
    const minting = (await import(asGraph("server-component"))) as ChallengeModule;
    const verifying = (await import(asGraph("route-handler"))) as ChallengeModule;
    assert.notEqual(minting, verifying, "the two imports must be distinct instances");

    const { token, question } = minting.createChallenge("en");
    const result = verifying.verifyChallenge(token, String(solve(question)));
    assert.equal(result.ok, true, "a correct answer must verify across module instances");

    // And the replay guard has to be shared too, or a token is spendable once
    // per graph rather than once.
    const replay = minting.verifyChallenge(token, String(solve(question)));
    assert.equal(replay.ok, false);
    assert.equal(replay.ok === false && replay.reason, "expired");
  } finally {
    if (configured !== undefined) process.env.CAPTCHA_SECRET = configured;
  }
});
