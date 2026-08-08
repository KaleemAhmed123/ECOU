// Audio in, structured request out.
//
// Called once when the buyer first speaks, and again for each follow-up answer.
// The difference is requestId: with one, this is round N and the prior fields
// are merged in rather than replaced, so answering "Timisoara" to "which city?"
// does not wipe out the apples named in the first breath.
//
// The response tells the client exactly one thing to do next: speak `question`
// and reopen the mic, or stop asking and show the confirmation form.

import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/catalog";
import { extractFromAudio, ExtractionError } from "@/lib/extract";
import { nextQuestion } from "@/lib/validation";
import {
  MAX_FOLLOW_UPS,
  createRequest,
  updateRequest,
  mergeFields,
  fieldsFromRequest,
  toClientView,
} from "@/lib/requests";
import { prisma } from "@/lib/prisma";
import { configuredBuyerRegion } from "@/lib/phone";
import { fmt, getDictionary, isLocale, LOCALE_TAGS, type Locale } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";

// Formats Gemini accepts as inline audio. The client sends 16 kHz mono WAV
// because that is the one format every browser can produce identically — see
// the note in src/lib/audio.ts.
const ACCEPTED = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/ogg",
  "audio/flac",
]);

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  // The interface language, which is only a hint: what the buyer actually spoke
  // comes back from the model and is what the follow-up question uses.
  const uiLocale: Locale = await getLocale();
  const d = getDictionary(uiLocale);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: d.errors.expectedAudio }, { status: 400 });
  }

  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return NextResponse.json({ error: d.errors.noAudio }, { status: 400 });
  }
  if (audio.size > MAX_BYTES) {
    return NextResponse.json({ error: d.errors.tooLong }, { status: 413 });
  }

  const mimeType = (audio.type || "audio/wav").split(";")[0].trim();
  if (!ACCEPTED.has(mimeType)) {
    return NextResponse.json(
      { error: fmt(d.errors.unreadableFormat, { mime: mimeType }, uiLocale) },
      { status: 415 },
    );
  }

  const requestId = typeof form.get("requestId") === "string" ? String(form.get("requestId")) : null;
  const sessionId = typeof form.get("sessionId") === "string" ? String(form.get("sessionId")) : null;

  try {
    const catalog = await getCatalog();
    const buyerRegion = configuredBuyerRegion();

    // Round N: load what we already know so the model can fill gaps rather than
    // start over, and so a dropped field survives on our side too.
    let prior = {};
    let followUpCount = 0;
    if (requestId) {
      const existing = await prisma.buyerRequest.findUnique({ where: { id: requestId } });
      if (!existing) {
        return NextResponse.json({ error: d.errors.requestExpired }, { status: 404 });
      }
      prior = fieldsFromRequest(existing);
      followUpCount = existing.followUpCount + 1;
    }

    const audioBase64 = Buffer.from(await audio.arrayBuffer()).toString("base64");
    const { fields, raw } = await extractFromAudio(
      audioBase64,
      mimeType,
      catalog,
      prior,
      uiLocale,
    );
    const merged = requestId ? mergeFields(prior, fields) : fields;

    // The language the buyer spoke governs everything said back to them. It is
    // resolved here rather than on the client because the client only knows
    // which button was pressed, not which language came out of the microphone.
    const spoken: Locale = isLocale(merged.language) ? merged.language : uiLocale;
    const spokenDict = getDictionary(spoken);

    const saved = requestId
      ? await updateRequest(requestId, merged, raw, followUpCount)
      : await createRequest(merged, raw, sessionId);

    const view = toClientView(merged, catalog, buyerRegion, spoken);

    // Nothing at all came back — silence, or a language we could not read.
    if (!merged.transcript && merged.productId == null) {
      return NextResponse.json({
        requestId: saved.id,
        request: view,
        question: spokenDict.questions.didNotCatch,
        language: spoken,
        speechTag: LOCALE_TAGS[spoken],
        canAskAgain: followUpCount < MAX_FOLLOW_UPS,
        followUpCount,
        heardNothing: true,
      });
    }

    const ask = followUpCount < MAX_FOLLOW_UPS ? nextQuestion(merged, catalog, spoken) : null;

    return NextResponse.json({
      requestId: saved.id,
      request: view,
      question: ask?.question ?? null,
      questionField: ask?.field ?? null,
      language: spoken,
      speechTag: LOCALE_TAGS[spoken],
      canAskAgain: followUpCount < MAX_FOLLOW_UPS,
      followUpCount,
      heardNothing: false,
    });
  } catch (err) {
    if (err instanceof ExtractionError) {
      console.error("[api/voice] extraction:", err.message, err.cause);
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[api/voice]", err);
    return NextResponse.json({ error: d.errors.readingFailed }, { status: 500 });
  }
}
