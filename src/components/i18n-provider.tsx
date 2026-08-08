"use client";

// Locale for client components.
//
// Only the locale crosses the boundary, not the dictionary: both dictionaries
// are static imports, so the client resolves its own strings and the RSC
// payload does not carry a copy of every string on every navigation.

import { createContext, useContext, useMemo } from "react";
import {
  FALLBACK_LOCALE,
  LOCALE_TAGS,
  getDictionary,
  type Dictionary,
  type Locale,
} from "@/lib/i18n";

type I18nValue = { locale: Locale; d: Dictionary; tag: string };

const I18nContext = createContext<I18nValue>({
  locale: FALLBACK_LOCALE,
  d: getDictionary(FALLBACK_LOCALE),
  tag: LOCALE_TAGS[FALLBACK_LOCALE],
});

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ locale, d: getDictionary(locale), tag: LOCALE_TAGS[locale] }),
    [locale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
