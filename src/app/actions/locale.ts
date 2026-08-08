"use server";

// Switching language.
//
// A cookie rather than a /ro/... URL prefix: the buyer flow is a single page
// holding recorder state and a half-filled confirmation form, and a route change
// mid-request would throw that away. The cookie survives the refresh, and
// `revalidatePath("/", "layout")` re-renders every server component with the
// new dictionary without a full navigation.

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LOCALE_COOKIE, isLocale } from "@/lib/i18n";

export async function setLocale(next: string): Promise<void> {
  if (!isLocale(next)) return;

  (await cookies()).set(LOCALE_COOKIE, next, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath("/", "layout");
}
