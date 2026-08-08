"use client";

// One header across the three surfaces: voice search, the public directory and
// admin. It exists mostly so the directory is discoverable — the SRS asks for
// "browse text catalog OR record a voice message", and an unlinked page is not
// an option a buyer has.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "./i18n-provider";
import { LanguageSwitcher } from "./language-switcher";

export function SiteHeader() {
  const { d } = useI18n();
  const pathname = usePathname();

  const links = [
    { href: "/", label: d.nav.home, exact: true },
    { href: "/directory", label: d.nav.directory, exact: false },
    { href: "/admin", label: d.nav.admin, exact: false },
  ];

  return (
    <header className="sticky top-0 z-20 border-b border-black/5 bg-white/80 backdrop-blur dark:border-white/10 dark:bg-black/50">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <LeafMark />
          {d.common.appName}
        </Link>

        <nav className="flex flex-1 items-center gap-1 text-sm">
          {links.map((link) => {
            const active = link.exact
              ? pathname === link.href
              : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 transition ${
                  active
                    ? "bg-emerald-600/10 font-medium text-emerald-700 dark:text-emerald-400"
                    : "opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <LanguageSwitcher />
      </div>
    </header>
  );
}

function LeafMark() {
  return (
    <span
      className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-600 text-white"
      aria-hidden
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20c0-8 6-14 16-16 0 10-6 16-16 16Z" />
        <path d="M4 20c4-4 7-6 12-8" />
      </svg>
    </span>
  );
}
