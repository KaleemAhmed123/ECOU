// Which language this request is in — server side.
//
// Order of authority:
//   1. the cookie, because an explicit click on the switcher must stick
//   2. Accept-Language, so a Romanian visitor never sees English first
//   3. DEFAULT_LOCALE, then Romanian
//
// Route handlers get the same answer as pages: `cookies()` and `headers()` both
// work in a Route Handler, so there is one code path rather than two.

import { cookies, headers } from "next/headers";
import {
  FALLBACK_LOCALE,
  LOCALE_COOKIE,
  getDictionary,
  isLocale,
  localeFromAcceptLanguage,
  type Dictionary,
  type Locale,
} from "./index.ts";

function configuredDefault(): Locale {
  const value = process.env.DEFAULT_LOCALE?.toLowerCase();
  return isLocale(value) ? value : FALLBACK_LOCALE;
}

export async function getLocale(): Promise<Locale> {
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookie)) return cookie;

  const accept = (await headers()).get("accept-language");
  return localeFromAcceptLanguage(accept) ?? configuredDefault();
}

/** Locale and its dictionary together — what almost every server file wants. */
export async function getTranslations(): Promise<{ locale: Locale; d: Dictionary }> {
  const locale = await getLocale();
  return { locale, d: getDictionary(locale) };
}
