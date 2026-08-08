// Hand out a challenge. Deliberately trivial: it holds no state, so refreshing
// or opening two tabs costs nothing and cannot be exhausted.

import { NextResponse } from "next/server";
import { createChallenge } from "@/lib/challenge";
import { getLocale } from "@/lib/i18n/server";

export async function GET() {
  const locale = await getLocale();
  const { token, question } = createChallenge(locale);

  return NextResponse.json(
    { token, question },
    // A cached challenge is a challenge everyone shares.
    { headers: { "cache-control": "no-store" } },
  );
}
