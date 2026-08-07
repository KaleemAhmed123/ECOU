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

/**
 * Decode whatever MediaRecorder produced, downmix to mono, resample to 16 kHz
 * and encode as WAV. OfflineAudioContext does the resampling because it is the
 * only resampler in the browser that is actually good.
 */
export async function toWav(recorded: Blob): Promise<Blob> {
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
  return encodeWav(rendered.getChannelData(0), TARGET_SAMPLE_RATE);
}

export type Recorder = {
  /** Resolves with 16 kHz mono WAV once the stream has flushed. */
  stop: () => Promise<Blob>;
  cancel: () => void;
};

/**
 * Start recording. The caller stops it; the returned promise resolves after
 * MediaRecorder's final dataavailable, which is why stop() is a promise rather
 * than a callback — awaiting the blob is the whole reason to call it.
 */
export async function startRecording(): Promise<Recorder> {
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
  recorder.start();

  const releaseMic = () => stream.getTracks().forEach((t) => t.stop());

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onstop = async () => {
          releaseMic();
          try {
            resolve(await toWav(new Blob(chunks, { type: recorder.mimeType })));
          } catch (err) {
            reject(err);
          }
        };
        recorder.onerror = (event) => {
          releaseMic();
          reject((event as unknown as { error?: Error }).error ?? new Error("Recording failed."));
        };
        recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = releaseMic;
      if (recorder.state !== "inactive") recorder.stop();
      else releaseMic();
    },
  };
}
