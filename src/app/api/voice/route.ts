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
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected an audio upload." }, { status: 400 });
  }

  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return NextResponse.json({ error: "No audio was recorded." }, { status: 400 });
  }
  if (audio.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "That recording is too long. Keep it under about a minute." },
      { status: 413 },
    );
  }

  const mimeType = (audio.type || "audio/wav").split(";")[0].trim();
  if (!ACCEPTED.has(mimeType)) {
    return NextResponse.json(
      { error: `This browser recorded ${mimeType}, which the speech model cannot read.` },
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
        return NextResponse.json({ error: "That request has expired." }, { status: 404 });
      }
      prior = fieldsFromRequest(existing);
      followUpCount = existing.followUpCount + 1;
    }

    const audioBase64 = Buffer.from(await audio.arrayBuffer()).toString("base64");
    const { fields, raw } = await extractFromAudio(audioBase64, mimeType, catalog, prior);
    const merged = requestId ? mergeFields(prior, fields) : fields;

    const saved = requestId
      ? await updateRequest(requestId, merged, raw, followUpCount)
      : await createRequest(merged, raw, sessionId);

    // Nothing at all came back — silence, or a language we could not read.
    if (!merged.transcript && merged.productId == null) {
      return NextResponse.json({
        requestId: saved.id,
        request: toClientView(merged, catalog, buyerRegion),
        question: "I did not catch that. Could you say it again?",
        canAskAgain: followUpCount < MAX_FOLLOW_UPS,
        followUpCount,
      });
    }

    const ask = followUpCount < MAX_FOLLOW_UPS ? nextQuestion(merged, catalog) : null;

    return NextResponse.json({
      requestId: saved.id,
      request: toClientView(merged, catalog, buyerRegion),
      question: ask?.question ?? null,
      questionField: ask?.field ?? null,
      canAskAgain: followUpCount < MAX_FOLLOW_UPS,
      followUpCount,
    });
  } catch (err) {
    if (err instanceof ExtractionError) {
      console.error("[api/voice] extraction:", err.message, err.cause);
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[api/voice]", err);
    return NextResponse.json({ error: "Something went wrong reading that." }, { status: 500 });
  }
}
