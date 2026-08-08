"use client";

// EN | RO, as a segmented control.
//
// It is a pair of buttons in a form rather than a <select>: the switch has to be
// visible without being opened, because the first thing a Romanian visitor
// landing on an English page needs is to *see* that Romanian exists.
//
// useTransition keeps the old page interactive while the server re-renders, so
// the control does not flash empty on a slow connection.

import { useTransition } from "react";
import { setLocale } from "@/app/actions/locale";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";

export function LanguageSwitcher() {
  const { locale, d } = useI18n();
  const [pending, startTransition] = useTransition();

  const choose = (next: Locale) => {
    if (next === locale) return;
    startTransition(async () => {
      await setLocale(next);
    });
  };

  return (
    <div
      role="group"
      aria-label={d.common.language}
      className={`inline-flex overflow-hidden rounded-full border border-black/10 text-xs dark:border-white/15 ${
        pending ? "opacity-60" : ""
      }`}
    >
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => choose(code)}
          aria-current={code === locale}
          lang={code}
          className={`px-3 py-1.5 font-medium uppercase tracking-wide transition ${
            code === locale
              ? "bg-emerald-600 text-white"
              : "opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          }`}
        >
          <span className="sr-only">{LOCALE_LABELS[code]}</span>
          <span aria-hidden>{code}</span>
        </button>
      ))}
    </div>
  );
}
