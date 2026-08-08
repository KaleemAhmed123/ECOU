// Speaking the follow-up questions.
//
// The single most important line in this file is the one that waits for `onend`
// before resolving. If the mic reopens while the browser is still talking, the
// question gets recorded, transcribed, and fed back to the model as if the buyer
// had said it — and the model helpfully extracts a product from our own prompt.
// Everything downstream is then wrong in a way that looks like a model failure.
//
// On Romanian: `ro-RO` voices are not installed by default on most desktops,
// though Windows ships Microsoft Andrei and both Android and iOS have one. When
// no Romanian voice exists we still set `utterance.lang = "ro-RO"` and let the
// browser substitute — a Romanian question read in an accent is understood; the
// same question read in English is not. `hasVoiceFor()` lets the UI say so
// rather than leaving the buyer wondering why it sounds odd.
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
function voiceFor(tag: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const prefix = tag.split("-")[0].toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase() === tag.toLowerCase() && v.localService) ??
    voices.find((v) => v.lang.toLowerCase() === tag.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix) && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ??
    null
  );
}

/** Whether this browser can actually speak that language, for an honest hint. */
export function hasVoiceFor(tag: string): boolean {
  return isSpeechSupported() && voiceFor(tag) !== null;
}

/**
 * Speak, and resolve only once the browser has actually stopped.
 *
 * The timeout is not optional. Chrome drops `onend` if the tab loses focus
 * mid-utterance, and without a fallback the UI would sit there forever with the
 * mic closed, which on stage looks exactly like a crash.
 */
export function speak(text: string, tag = "en-GB"): Promise<void> {
  if (!isSpeechSupported() || !text.trim()) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const synth = window.speechSynthesis;
    synth.cancel(); // never queue behind a previous question

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = tag;
    // Romanian synthesis runs a touch fast for a question someone has to answer
    // out loud; the default rate is fine in English.
    utterance.rate = tag.startsWith("ro") ? 0.95 : 1;
    utterance.pitch = 1;

    const voice = voiceFor(tag);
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
