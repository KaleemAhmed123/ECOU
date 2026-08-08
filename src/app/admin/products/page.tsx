// The catalogue, as the admin sees it.
//
// Sorted by category then by name, and showing how many producers list each
// one, because the question this page usually answers is "why did nothing match
// for X" — and the answer is nearly always that nobody lists it.

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/i18n/server";
import { plural } from "@/lib/i18n";
import { productName } from "@/lib/product-label";
import { foldForSearch } from "@/lib/directory";
import { redirectIfNotAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

const ORDER = ["FRUIT", "VEGETABLE", "GRAIN", "DAIRY", "OTHER"] as const;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await redirectIfNotAdmin();
  const { q } = await searchParams;
  const { locale, d } = await getTranslations();

  const query = (q ?? "").trim();
  const products = await prisma.product.findMany({
    include: { _count: { select: { listings: true } } },
    orderBy: { name: "asc" },
  });

  const needle = foldForSearch(query);
  const filtered = needle
    ? products.filter((p) =>
        [p.name, p.nameRo, p.slug, ...p.aliases].some((value) =>
          foldForSearch(value).includes(needle),
        ),
      )
    : products;

  const collator = new Intl.Collator(locale === "ro" ? "ro" : "en");
  const sorted = [...filtered].sort(
    (a, b) =>
      ORDER.indexOf(a.category as never) - ORDER.indexOf(b.category as never) ||
      collator.compare(productName(a, locale), productName(b, locale)),
  );

  return (
    <>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">{d.admin.products.title}</h2>
          <p className="mt-0.5 max-w-xl text-sm opacity-60">{d.admin.products.subtitle}</p>
        </div>
        <Link
          href="/admin/products/new"
          className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700"
        >
          {d.admin.products.newProduct}
        </Link>
      </header>

      <form method="get" className="mb-5 flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder={d.directory.searchPlaceholder}
          aria-label={d.common.search}
          className="flex-1 rounded-xl border border-black/15 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-600 dark:border-white/20 dark:bg-black/30"
        />
        <button className="rounded-xl bg-black/80 px-4 py-2 text-sm font-medium text-white transition hover:bg-black dark:bg-white/90 dark:text-black">
          {d.common.search}
        </button>
      </form>

      {sorted.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-black/15 p-12 text-center text-sm opacity-60 dark:border-white/20">
          {d.admin.products.empty}
        </p>
      ) : (
        <ul className="divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 dark:divide-white/10 dark:border-white/15">
          {sorted.map((p) => (
            <li key={p.id}>
              <Link
                href={`/admin/products/${p.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 transition hover:bg-black/[0.03] dark:hover:bg-white/5"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {productName(p, locale)}
                    {p.imported && (
                      <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-normal text-amber-700 dark:text-amber-400">
                        {d.directory.imported}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 truncate text-sm opacity-55">
                    {d.categories[p.category as keyof typeof d.categories] ?? p.category}
                    {" · "}
                    <span className="font-mono text-xs">{p.slug}</span>
                    {p.aliases.length > 0 && (
                      <span className="opacity-80"> · {p.aliases.slice(0, 4).join(", ")}</span>
                    )}
                  </p>
                </div>
                <p
                  className={`shrink-0 text-sm tabular-nums ${
                    p._count.listings === 0 ? "text-amber-700 dark:text-amber-400" : "opacity-60"
                  }`}
                >
                  {plural(
                    locale,
                    p._count.listings,
                    d.admin.products.listingCount,
                    d.admin.products.listingCountPlural,
                  )}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
