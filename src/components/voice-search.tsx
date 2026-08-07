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

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CatalogResponse, RequestView, VoiceResponse } from "@/lib/api-types";
import type { RegionCode } from "@/lib/phone";
import { isApiError } from "@/lib/api-types";
import { isRecordingSupported, startRecording, type Recorder } from "@/lib/audio";
import { isSpeechSupported, primeVoices, speak, stopSpeaking } from "@/lib/speech";
import { ConfirmForm } from "./confirm-form";

type Phase = "idle" | "recording" | "thinking" | "asking" | "confirm" | "done";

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

export function VoiceSearch({
  catalog,
  buyerRegion,
}: {
  catalog: CatalogResponse;
  buyerRegion: Exclude<RegionCode, "INTL">;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [request, setRequest] = useState<RequestView | null>(null);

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

  const upload = useCallback(async (wav: Blob, existingId: string | null) => {
    const form = new FormData();
    form.append("audio", wav, "speech.wav");
    form.append("sessionId", sessionId());
    if (existingId) form.append("requestId", existingId);

    const response = await fetch("/api/voice", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok || isApiError(data)) {
      throw new Error(isApiError(data) ? data.error : "Could not read that recording.");
    }
    return data as VoiceResponse;
  }, []);

  const beginRecording = useCallback(async () => {
    setError(null);
    cancelledRef.current = false;
    try {
      recorderRef.current = await startRecording();
      setPhase("recording");
    } catch {
      setError(
        "I could not open the microphone. Check the browser's permission prompt and try again.",
      );
      setPhase("idle");
    }
  }, []);

  const finishRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;

    setPhase("thinking");
    setQuestion(null);

    try {
      const wav = await recorder.stop();
      const result = await upload(wav, requestId);
      if (cancelledRef.current) return;

      setRequestId(result.requestId);
      setRequest(result.request);

      if (result.question && result.canAskAgain) {
        setQuestion(result.question);
        setPhase("asking");
        // The mic stays shut until the browser has finished talking.
        await speak(result.question);
        if (cancelledRef.current) return;
        await beginRecording();
        return;
      }

      setPhase("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setPhase(requestId ? "confirm" : "idle");
    }
  }, [beginRecording, requestId, upload]);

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
        <h2 className="text-lg font-medium">This browser cannot record audio</h2>
        <p className="mt-2 text-sm opacity-70">
          Ecou needs microphone access and the Web Audio API. Chrome, Edge or Safari on a
          desktop or phone will work.
        </p>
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
        onRestart={startOver}
        onSent={() => setPhase("done")}
        error={error}
      />
    );
  }

  return (
    <Panel>
      <div className="flex flex-col items-center gap-6 py-4">
        <MicButton phase={phase} onStart={beginRecording} onStop={finishRecording} />

        <div className="min-h-16 text-center">
          {phase === "idle" && (
            <p className="text-sm opacity-70">
              Tap the microphone and say what you are looking for.
              <br />
              <span className="opacity-60">
                For example: &ldquo;I need 200 kilos of apples in Timisoara&rdquo;
              </span>
            </p>
          )}
          {phase === "recording" && (
            <p className="text-sm font-medium">Listening — tap again when you are done.</p>
          )}
          {phase === "thinking" && <p className="text-sm opacity-70">Working out what you need…</p>}
          {phase === "asking" && question && (
            <p className="text-base font-medium">
              {question}
              {isSpeechSupported() && (
                <span className="mt-1 block text-xs font-normal opacity-60">
                  The microphone reopens when I finish speaking.
                </span>
              )}
            </p>
          )}
        </div>

        {request?.transcript && phase !== "idle" && (
          <p className="max-w-md rounded-lg bg-black/5 px-4 py-3 text-center text-sm italic opacity-80 dark:bg-white/10">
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
}: {
  phase: Phase;
  onStart: () => void;
  onStop: () => void;
}) {
  const recording = phase === "recording";
  const busy = phase === "thinking" || phase === "asking";

  return (
    <button
      type="button"
      onClick={recording ? onStop : onStart}
      disabled={busy}
      aria-label={recording ? "Stop recording" : "Start recording"}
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
