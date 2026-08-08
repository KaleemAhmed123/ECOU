"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Labels are passed in rather than read from context because the admin layout
 * is a server component holding the dictionary already — one prop beats a
 * second provider.
 */
export function AdminTabs({
  labels,
}: {
  labels: { overview: string; producers: string; products: string };
}) {
  const pathname = usePathname();

  const tabs = [
    { href: "/admin", label: labels.overview, exact: true },
    { href: "/admin/producers", label: labels.producers, exact: false },
    { href: "/admin/products", label: labels.products, exact: false },
  ];

  return (
    <nav className="flex gap-1 border-b border-black/10 dark:border-white/10">
      {tabs.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm transition ${
              active
                ? "border-emerald-600 font-medium text-emerald-700 dark:text-emerald-400"
                : "border-transparent opacity-60 hover:opacity-100"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
