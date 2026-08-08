"use client";

// The whole buyer journey, as one state machine.
//
// idle → recording → thinking → (asking → recording → thinking)* → confirm → done
//
// Two rules govern the loop, and both come from things that go wrong on stage:
//
//  - The mic never reopens until speak() has resolved. Otherwise the browser
//    records its own question and the model extracts a product from our prompt.
//  - At most two follow-up rounds. Past that the buyer feels interrogated, so we
//    stop asking and show them the form to finish by hand.
//
// The form is not a fallback for failure — it is always the last step, even when
// the model got everything right. SMS is irreversible and costs money, so a
// machine transcription never dispatches unreviewed.
//
// Language is decided by the microphone, not by the switcher in the header: the
// server reports which language the buyer actually spoke, and the question comes
// back already written in it. Someone can browse in English and speak Romanian
// and the conversation follows them.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CatalogResponse, RequestView, VoiceResponse } from "@/lib/api-types";
import type { RegionCode } from "@/lib/phone";
import { isApiError } from "@/lib/api-types";
import {
  MAX_RECORDING_MS,
  isRecordingSupported,
  startRecording,
  type Recorder,
} from "@/lib/audio";
import { hasVoiceFor, isSpeechSupported, primeVoices, speak, stopSpeaking } from "@/lib/speech";
import { fmt } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import { ConfirmForm } from "./confirm-form";
import type { ChallengeView } from "./challenge";

type Phase = "idle" | "recording" | "thinking" | "asking" | "nothing" | "confirm" | "done";

// Capability detection has to survive server rendering: the server cannot know
// whether the browser has a microphone, so it renders the optimistic case and
// the client corrects it on hydration. useSyncExternalStore is the sanctioned
// way to read a browser-only value without a setState-in-effect cascade.
const NO_OP_SUBSCRIBE = () => () => {};

function sessionId(): string {
  const key = "ecou.session";
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
  }
  return id;
}

/** What the catalogue hands over when a buyer clicks "request this". */
export type Preselect = {
  productId: number;
  cityId: number | null;
  countyId: number | null;
};

export function VoiceSearch({
  catalog,
  buyerRegion,
  preselect = null,
  challenge = null,
}: {
  catalog: CatalogResponse;
  buyerRegion: Exclude<RegionCode, "INTL">;
  preselect?: Preselect | null;
  /** Minted during the server render so the confirmation form never waits. */
  challenge?: ChallengeView | null;
}) {
  const { d, tag, locale } = useI18n();

  const [phase, setPhase] = useState<Phase>(preselect ? "thinking" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [speechTag, setSpeechTag] = useState<string>(tag);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [request, setRequest] = useState<RequestView | null>(null);
  // Why we ended up on the "heard nothing" screen: a silent recording is a
  // microphone problem and an unreadable one is not, and the advice differs.
  const [nothingReason, setNothingReason] = useState<"silent" | "unreadable">("unreadable");
  const [level, setLevel] = useState(0);
  const [remainingMs, setRemainingMs] = useState(MAX_RECORDING_MS);

  const supported = useSyncExternalStore(NO_OP_SUBSCRIBE, isRecordingSupported, () => true);

  const recorderRef = useRef<Recorder | null>(null);
  // The recording loop is async and reads this after awaits, where a closed-over
  // state value would be stale — "start over" mid-question has to actually stop
  // the loop rather than let a resolved promise reopen the mic.
  const cancelledRef = useRef(false);

  useEffect(() => {
    primeVoices();
    return () => {
      stopSpeaking();
      recorderRef.current?.cancel();
    };
  }, []);

  // Arrived from the catalogue rather than the microphone: mint a request from
  // the chosen product and go straight to the confirmation screen. React 18
  // mounts effects twice in development, so the guard is a ref rather than a
  // dependency — a double-mount must not create two rows.
  const preselectStarted = useRef(false);
  useEffect(() => {
    if (!preselect || preselectStarted.current) return;
    preselectStarted.current = true;

    (async () => {
      try {
        const response = await fetch("/api/request", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...preselect, sessionId: sessionId() }),
        });
        const data = await response.json();
        if (!response.ok || isApiError(data)) throw new Error("could not start");

        setRequestId(data.requestId);
        setRequest(data.request as RequestView);
        setPhase("confirm");
      } catch {
        // Falling back to the microphone is better than an error screen: the
        // buyer can still say what they wanted.
        setPhase("idle");
      }
    })();
  }, [preselect]);

  const upload = useCallback(
    async (wav: Blob, existingId: string | null) => {
      const form = new FormData();
      form.append("audio", wav, "speech.wav");
      form.append("sessionId", sessionId());
      if (existingId) form.append("requestId", existingId);

      const response = await fetch("/api/voice", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok || isApiError(data)) {
        throw new Error(isApiError(data) ? data.error : d.voice.readError);
      }
      return data as VoiceResponse;
    },
    [d.voice.readError],
  );

  // The cap inside the recorder has to reach the same stop path the button
  // uses, and it is armed before finishRecording exists — hence the ref.
  const finishRef = useRef<(() => void) | null>(null);

  const beginRecording = useCallback(async () => {
    setError(null);
    setLevel(0);
    setRemainingMs(MAX_RECORDING_MS);
    cancelledRef.current = false;
    try {
      recorderRef.current = await startRecording({
        maxMs: MAX_RECORDING_MS,
        onLimit: () => finishRef.current?.(),
      });
      setPhase("recording");
    } catch {
      setError(d.voice.micError);
      setPhase("idle");
    }
  }, [d.voice.micError]);

  const finishRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;

    setPhase("thinking");
    setQuestion(null);

    try {
      const recording = await recorder.stop();
      if (cancelledRef.current) return;

      // Nothing on the tape. Saying so here costs one screen; sending it costs
      // an API call, a slice of the daily quota, and four seconds of the buyer
      // waiting to be told the same thing.
      if (recording.silent) {
        setNothingReason("silent");
        setPhase("nothing");
        return;
      }

      const result = await upload(recording.wav, requestId);
      if (cancelledRef.current) return;

      setRequestId(result.requestId);
      setRequest(result.request);
      setSpeechTag(result.speechTag || tag);

      if (result.question && result.canAskAgain) {
        setQuestion(result.question);
        setPhase("asking");
        // The mic stays shut until the browser has finished talking, and it
        // talks in whichever language the buyer used.
        await speak(result.question, result.speechTag || tag);
        if (cancelledRef.current) return;
        await beginRecording();
        return;
      }

      // We are out of follow-up rounds and still have nothing. Dropping the
      // buyer on an empty form here is what made this feel broken: the form
      // looks like it lost their answer rather than never having had one.
      if (result.heardNothing) {
        setNothingReason("unreadable");
        setPhase("nothing");
        return;
      }

      // The phone number is never *taken* by voice — a mis-heard digit fails
      // silently and nobody ever learns why the deal did not happen. But it
      // still has to be asked for: the buyer has been talking, not reading, and
      // arriving at a form with a quietly empty field reads as the app having
      // lost it. So it is asked aloud and answered on the keyboard.
      if (!result.request.buyerPhone) {
        void speak(d.voice.phonePrompt, tag);
      }

      setPhase("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : d.voice.genericError);
      setPhase(requestId ? "confirm" : "idle");
    }
  }, [beginRecording, d.voice.genericError, d.voice.phonePrompt, requestId, tag, upload]);

  useEffect(() => {
    finishRef.current = () => void finishRecording();
  }, [finishRecording]);

  // The meter and the countdown both read the live recorder rather than any
  // state we keep, so a microphone that is muted at the OS level shows a flat
  // bar instead of an encouraging animation.
  useEffect(() => {
    if (phase !== "recording") return;

    let frame = 0;
    const tick = () => {
      const recorder = recorderRef.current;
      if (recorder) {
        setLevel(recorder.level());
        setRemainingMs(Math.max(0, MAX_RECORDING_MS - recorder.elapsedMs()));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  const startOver = useCallback(() => {
    cancelledRef.current = true;
    stopSpeaking();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setPhase("idle");
    setRequest(null);
    setRequestId(null);
    setQuestion(null);
    setError(null);
  }, []);

  if (!supported) {
    return (
      <Panel>
        <h2 className="text-lg font-medium">{d.voice.notSupportedTitle}</h2>
        <p className="mt-2 text-sm opacity-70">{d.voice.notSupportedBody}</p>
      </Panel>
    );
  }

  if (phase === "nothing") {
    return (
      <Panel>
        <div className="py-2 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/15 text-amber-600">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M12 8v5M12 17h.01" />
            </svg>
          </div>
          <h2 className="mt-4 text-lg font-medium">{d.voice.heardNothingTitle}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm opacity-70">
            {nothingReason === "silent" ? d.voice.heardNothingSilent : d.voice.heardNothingUnclear}
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => void beginRecording()}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-700"
            >
              {d.voice.tryAgain}
            </button>
            {/* Only offered when there is a request to open. On a first silent
                take there is nothing to type into yet. */}
            {requestId && request && (
              <button
                type="button"
                onClick={() => setPhase("confirm")}
                className="rounded-xl border border-black/15 px-4 py-3 text-sm transition hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
              >
                {d.voice.typeInstead}
              </button>
            )}
          </div>
        </div>
      </Panel>
    );
  }

  if (phase === "confirm" || phase === "done") {
    return (
      <ConfirmForm
        requestId={requestId!}
        initial={request!}
        catalog={catalog}
        buyerRegion={buyerRegion}
        sessionId={sessionId()}
        challenge={challenge}
        onRestart={startOver}
        onSent={() => setPhase("done")}
        error={error}
      />
    );
  }

  return (
    <Panel>
      <div className="flex flex-col items-center gap-6 py-4">
        <MicButton
          phase={phase}
          onStart={beginRecording}
          onStop={finishRecording}
          startLabel={d.voice.startRecording}
          stopLabel={d.voice.stopRecording}
        />

        <div className="min-h-16 text-center">
          {phase === "idle" && (
            <p className="text-sm opacity-70">
              {d.voice.tapToSpeak}
              <br />
              <span className="opacity-60">{d.voice.example}</span>
            </p>
          )}
          {phase === "recording" && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-sm font-medium">{d.voice.listening}</p>
              <LevelMeter level={level} label={d.voice.levelLabel} />
              <p
                className={`text-xs tabular-nums ${
                  remainingMs <= 10_000 ? "text-amber-700 dark:text-amber-400" : "opacity-55"
                }`}
              >
                {fmt(d.voice.secondsLeft, { seconds: Math.ceil(remainingMs / 1000) }, locale)}
              </p>
            </div>
          )}
          {phase === "thinking" && <p className="text-sm opacity-70">{d.voice.thinking}</p>}
          {phase === "asking" && question && (
            <p className="text-base font-medium" lang={speechTag}>
              {question}
              {isSpeechSupported() && hasVoiceFor(speechTag) && (
                <span className="mt-1 block text-xs font-normal opacity-60">
                  {d.voice.micReopens}
                </span>
              )}
            </p>
          )}
        </div>

        {request?.transcript && phase !== "idle" && (
          <p
            lang={speechTag}
            className="max-w-md rounded-lg bg-black/5 px-4 py-3 text-center text-sm italic opacity-80 dark:bg-white/10"
          >
            “{request.transcript}”
          </p>
        )}

        {error && (
          <p className="max-w-md rounded-lg bg-red-500/10 px-4 py-3 text-center text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
      </div>
    </Panel>
  );
}

/**
 * Twelve bars driven by the live microphone level.
 *
 * Deliberately not a smooth animation: discrete bars make "nothing is arriving"
 * unmistakable, where a pulsing circle looks alive whether or not the
 * microphone is. The scale is square-root because speech spends most of its
 * time in the bottom of a linear one, which reads as a dead meter.
 */
function LevelMeter({ level, label }: { level: number; label: string }) {
  const BARS = 12;
  const lit = Math.round(Math.sqrt(Math.min(1, Math.max(0, level))) * BARS);

  return (
    <div
      className="flex h-6 items-end gap-1"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
      aria-label={label}
    >
      {Array.from({ length: BARS }, (_, i) => (
        <span
          key={i}
          className={`w-1.5 rounded-full transition-[height,background-color] duration-75 ${
            i < lit ? "bg-emerald-500" : "bg-black/12 dark:bg-white/15"
          }`}
          style={{ height: `${30 + (i / (BARS - 1)) * 70}%` }}
        />
      ))}
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white/50 p-6 shadow-sm backdrop-blur dark:border-white/15 dark:bg-white/5">
      {children}
    </section>
  );
}

function MicButton({
  phase,
  onStart,
  onStop,
  startLabel,
  stopLabel,
}: {
  phase: Phase;
  onStart: () => void;
  onStop: () => void;
  startLabel: string;
  stopLabel: string;
}) {
  const recording = phase === "recording";
  const busy = phase === "thinking" || phase === "asking";

  return (
    <button
      type="button"
      onClick={recording ? onStop : onStart}
      disabled={busy}
      aria-label={recording ? stopLabel : startLabel}
      className={[
        "relative flex h-24 w-24 items-center justify-center rounded-full transition",
        "focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40",
        recording
          ? "bg-red-600 text-white"
          : busy
            ? "cursor-not-allowed bg-black/10 text-black/40 dark:bg-white/10 dark:text-white/40"
            : "bg-emerald-600 text-white hover:bg-emerald-700",
      ].join(" ")}
    >
      {recording && (
        <span className="absolute inset-0 animate-ping rounded-full bg-red-600/40" aria-hidden />
      )}
      {busy ? <Spinner /> : <MicIcon />}
    </button>
  );
}

function MicIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v4" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin" width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
