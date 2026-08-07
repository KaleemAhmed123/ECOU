// Speaking the follow-up questions.
//
// The single most important line in this file is the one that waits for `onend`
// before resolving. If the mic reopens while the browser is still talking, the
// question gets recorded, transcribed, and fed back to the model as if the buyer
// had said it — and the model helpfully extracts a product from our own prompt.
// Everything downstream is then wrong in a way that looks like a model failure.
//
// Browser-only: SpeechSynthesis is not available on the server.

const FALLBACK_MS_PER_CHAR = 90;
const FALLBACK_FLOOR_MS = 2500;

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Voices load asynchronously in Chrome — the first getVoices() after page load
 * returns an empty array and populates later via voiceschanged.
 */
function englishVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang === "en-GB" && v.localService) ??
    voices.find((v) => v.lang.startsWith("en") && v.localService) ??
    voices.find((v) => v.lang.startsWith("en")) ??
    null
  );
}

/**
 * Speak, and resolve only once the browser has actually stopped.
 *
 * The timeout is not optional. Chrome drops `onend` if the tab loses focus
 * mid-utterance, and without a fallback the UI would sit there forever with the
 * mic closed, which on stage looks exactly like a crash.
 */
export function speak(text: string): Promise<void> {
  if (!isSpeechSupported() || !text.trim()) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const synth = window.speechSynthesis;
    synth.cancel(); // never queue behind a previous question

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-GB";
    utterance.rate = 1;
    utterance.pitch = 1;

    const voice = englishVoice();
    if (voice) utterance.voice = voice;

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };

    const timer = setTimeout(
      finish,
      Math.max(FALLBACK_FLOOR_MS, text.length * FALLBACK_MS_PER_CHAR),
    );

    utterance.onend = finish;
    utterance.onerror = finish;

    synth.speak(utterance);
  });
}

export function stopSpeaking(): void {
  if (isSpeechSupported()) window.speechSynthesis.cancel();
}

/**
 * Nudge Chrome into loading its voice list. Call once on mount so the first
 * question is not read in the default robotic fallback voice.
 */
export function primeVoices(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.getVoices();
}
