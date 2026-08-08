"use client";

// The arithmetic gate on the confirmation screen.
//
// It reports upward rather than validating locally: `onSolved` fires with the
// token and whatever the buyer typed, and the *server* decides whether that
// answer is right. A client-side check here would be theatre — the endpoint it
// protects is reachable without ever loading this component.
//
// The first challenge arrives as a prop, minted during the server render, so
// this component has no effect and no loading state: the sum is on screen in
// the first paint. Only the "new sum" button fetches, and that is an event.
// Switching language re-renders the page from the server, which hands down a
// challenge phrased in the new language for free.
//
// Deliberately not a modal and not on the first screen. It sits directly above
// the send button, where the buyer already is, so it costs one field rather
// than one step.

import { useState } from "react";
import { useI18n } from "./i18n-provider";

export type ChallengeView = { token: string; question: string };

type Solved = { token: string; answer: string } | null;

export function Challenge({
  initial,
  onSolved,
}: {
  initial: ChallengeView | null;
  onSolved: (value: Solved) => void;
}) {
  const { d, locale } = useI18n();

  const [challenge, setChallenge] = useState<ChallengeView | null>(initial);
  const [answer, setAnswer] = useState("");

  const refresh = async () => {
    try {
      const response = await fetch("/api/challenge", { cache: "no-store" });
      const data = await response.json();
      if (data?.token && data?.question) setChallenge(data as ChallengeView);
    } catch {
      // Keep the sum already on screen. It may well still be valid, and
      // replacing it with an error would strand a buyer whose network blipped.
    }
    setAnswer("");
    onSolved(null);
  };

  const change = (value: string) => {
    setAnswer(value);
    onSolved(challenge && value.trim() ? { token: challenge.token, answer: value.trim() } : null);
  };

  if (!challenge) return null;

  return (
    <div className="rounded-xl border border-black/10 p-3 dark:border-white/15">
      <p className="text-sm font-medium">{d.confirm.verifyTitle}</p>
      <div className="mt-2 flex items-center gap-3">
        <label className="flex flex-1 items-center gap-2 text-sm">
          <span lang={locale} className="select-none">
            {challenge.question} =
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={answer}
            onChange={(e) => change(e.target.value)}
            aria-label={d.confirm.verifyAnswer}
            className="w-20 rounded-lg border border-black/15 bg-white px-3 py-1.5 text-sm tabular-nums outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/20 dark:bg-black/30"
          />
        </label>
        <button
          type="button"
          onClick={() => void refresh()}
          className="rounded-lg px-2 py-1 text-xs underline opacity-60 transition hover:opacity-100"
        >
          {d.confirm.verifyNew}
        </button>
      </div>
      <p className="mt-1.5 text-xs opacity-60">{d.confirm.verifyHint}</p>
    </div>
  );
}
