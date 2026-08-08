// Recording, and getting it into a format the model will actually read.
//
// MediaRecorder does not produce the same thing twice across browsers: Chrome
// gives you audio/webm;codecs=opus, Firefox ogg/opus, Safari audio/mp4. Gemini
// does not accept all of those, so uploading the raw recording means the demo
// works on the laptop it was built on and fails on the client's.
//
// So whatever came out of MediaRecorder gets decoded and re-encoded here as
// 16 kHz mono PCM WAV — a format every browser can produce identically and the
// model definitely reads. 16 kHz because speech recognition gains nothing above
// it and it keeps a 30-second clip under a megabyte.
//
// Browser-only: this touches AudioContext and getUserMedia.

const TARGET_SAMPLE_RATE = 16000;

/**
 * How long the microphone may stay open.
 *
 * There used to be no limit at all, and that is a worse failure than it sounds:
 * the buyer taps to speak, says their piece, and nothing stops the recording —
 * so a forgotten tap runs until the 8 MB upload cap rejects it minutes later,
 * with the whole wait spent believing it was working. 45 seconds is roughly
 * three times the longest real request ("I need 200 kilos of apples in
 * Timisoara, organic if possible") and about 1.4 MB of WAV.
 */
export const MAX_RECORDING_MS = 45_000;

/**
 * Peak amplitude below which a recording is treated as silence.
 *
 * 0.01 is -40 dBFS. Speech through a laptop microphone peaks an order of
 * magnitude above that even softly spoken, and the browser's own noise
 * suppression pushes room tone well below it — so this catches a muted or
 * unplugged microphone rather than a quiet talker.
 */
const SILENCE_PEAK = 0.01;

/** MediaRecorder mime types worth trying, best first. */
const PREFERRED = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];

export function pickRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return PREFERRED.find((type) => MediaRecorder.isTypeSupported(type));
}

export function isRecordingSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined" &&
    typeof AudioContext !== "undefined"
  );
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

/** Mono Float32 samples → 16-bit PCM WAV. */
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // format: PCM
  view.setUint16(22, 1, true); // channels: mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    // Clamp before scaling; a value past ±1 wraps to the opposite rail and
    // becomes an audible click.
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

/** Loudest sample in the buffer, 0–1. */
export function peakAmplitude(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = Math.abs(samples[i]);
    if (value > peak) peak = value;
  }
  return peak;
}

/** Whether a recording is quiet enough to be a dead microphone rather than speech. */
export function isEffectivelySilent(peak: number): boolean {
  return peak < SILENCE_PEAK;
}

export type Recording = {
  wav: Blob;
  /** Loudest sample, 0–1. Near zero means the microphone captured nothing. */
  peak: number;
  durationSec: number;
  /** True when the audio is too quiet to be worth an API call. */
  silent: boolean;
};

/**
 * Decode whatever MediaRecorder produced, downmix to mono, resample to 16 kHz
 * and encode as WAV. OfflineAudioContext does the resampling because it is the
 * only resampler in the browser that is actually good.
 *
 * The peak comes back with the blob because this is the one place the samples
 * are already in hand — measuring silence anywhere else would mean decoding the
 * same audio twice.
 */
export async function toWav(recorded: Blob): Promise<Recording> {
  const arrayBuffer = await recorded.arrayBuffer();

  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(arrayBuffer);
  } finally {
    void context.close();
  }

  const frames = Math.ceil((decoded.duration * TARGET_SAMPLE_RATE) as number);
  const offline = new OfflineAudioContext(1, frames, TARGET_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();

  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);
  const peak = peakAmplitude(samples);

  return {
    wav: encodeWav(samples, TARGET_SAMPLE_RATE),
    peak,
    durationSec: decoded.duration,
    silent: isEffectivelySilent(peak),
  };
}

export type Recorder = {
  /** Resolves with 16 kHz mono WAV once the stream has flushed. */
  stop: () => Promise<Recording>;
  cancel: () => void;
  /** Instantaneous input level, 0–1, for the meter. Cheap enough for every frame. */
  level: () => number;
  /** Milliseconds since the microphone opened, for the countdown. */
  elapsedMs: () => number;
};

/**
 * Start recording. The caller stops it; the returned promise resolves after
 * MediaRecorder's final dataavailable, which is why stop() is a promise rather
 * than a callback — awaiting the blob is the whole reason to call it.
 */
export async function startRecording(
  options: { maxMs?: number; onLimit?: () => void } = {},
): Promise<Recorder> {
  const maxMs = options.maxMs ?? MAX_RECORDING_MS;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      // The browser's own processing is far better than anything we would do
      // to the samples afterwards, and a demo room is never quiet.
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const mimeType = pickRecordingMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  // A live analyser on the same stream, so the meter reflects the microphone
  // itself rather than our belief that it is open. This is the difference
  // between "it is listening" and "it looks like it is listening".
  const meterContext = new AudioContext();
  const analyser = meterContext.createAnalyser();
  analyser.fftSize = 1024;
  meterContext.createMediaStreamSource(stream).connect(analyser);
  const frame = new Uint8Array(analyser.fftSize);

  const startedAt = Date.now();
  recorder.start();

  // The cap fires a callback rather than stopping the recorder itself: the
  // caller owns the one stop path, and two of them racing is how a blob gets
  // resolved twice or lost entirely.
  const limit = setTimeout(() => options.onLimit?.(), maxMs);

  const release = () => {
    clearTimeout(limit);
    stream.getTracks().forEach((t) => t.stop());
    void meterContext.close();
  };

  return {
    stop: () =>
      new Promise<Recording>((resolve, reject) => {
        recorder.onstop = async () => {
          release();
          try {
            resolve(await toWav(new Blob(chunks, { type: recorder.mimeType })));
          } catch (err) {
            reject(err);
          }
        };
        recorder.onerror = (event) => {
          release();
          reject((event as unknown as { error?: Error }).error ?? new Error("Recording failed."));
        };
        recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = release;
      if (recorder.state !== "inactive") recorder.stop();
      else release();
    },
    level: () => {
      // Byte time domain data is centred on 128; the distance from it is the
      // amplitude. Peak rather than RMS because it has to react on the first
      // syllable, and a meter that lags reads as a meter that is broken.
      analyser.getByteTimeDomainData(frame);
      let peak = 0;
      for (let i = 0; i < frame.length; i++) {
        const value = Math.abs(frame[i] - 128) / 128;
        if (value > peak) peak = value;
      }
      return peak;
    },
    elapsedMs: () => Date.now() - startedAt,
  };
}
