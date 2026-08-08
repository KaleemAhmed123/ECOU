// The public catalogue — the other half of SRS section 3, step 1.
//
// Server-rendered with no client JavaScript at all: every filter is a link or a
// GET form. That is not minimalism for its own sake. The buyer this is for is on
// a phone on a rural connection, and a catalogue that needs 200 kB of hydration
// before it can filter by county is a catalogue they close.
//
// What a card has to answer, in the order a buyer asks it: is this the thing I
// want, is anyone near me selling it, roughly what will it cost, and is it even
// the season for it.

import Link from "next/link";
import { getCatalog } from "@/lib/catalog";
import { getDirectory, matchesSearch, type ProductSummary } from "@/lib/directory";
import { productName } from "@/lib/product-label";
import { getTranslations } from "@/lib/i18n/server";
import { fmt, plural, type Locale } from "@/lib/i18n";
import type { Dictionary } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type Search = {
  q?: string;
  category?: string;
  county?: string;
  sort?: string;
};

const CATEGORIES = ["FRUIT", "VEGETABLE", "GRAIN", "DAIRY", "OTHER"] as const;
const SORTS = ["name", "price", "producers"] as const;
type Sort = (typeof SORTS)[number];

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  const { locale, d } = await getTranslations();

  const query = (params.q ?? "").trim();
  const category = CATEGORIES.includes(params.category as never) ? params.category! : null;
  const countyId = Number.isFinite(Number(params.county)) && params.county ? Number(params.county) : null;
  const sort: Sort = SORTS.includes(params.sort as never) ? (params.sort as Sort) : "name";

  const [catalog, products] = await Promise.all([getCatalog(), getDirectory({ countyId })]);

  const month = new Date().getMonth() + 1;
  const collator = new Intl.Collator(locale === "ro" ? "ro" : "en");

  const filtered = products
    .filter((p) => (category ? p.category === category : true))
    .filter((p) => matchesSearch(p, query))
    // A county filter is a question about who is nearby, so a product nobody
    // there carries is noise rather than a result.
    .filter((p) => (countyId != null ? p.producerCount > 0 : true))
    .sort((a, b) => {
      if (sort === "producers") return b.producerCount - a.producerCount ||
        collator.compare(productName(a, locale), productName(b, locale));
      if (sort === "price") {
        // Products nobody lists have no price; they belong at the end rather
        // than pretending to be free.
        if (a.minPrice == null && b.minPrice == null) return 0;
        if (a.minPrice == null) return 1;
        if (b.minPrice == null) return -1;
        return a.minPrice - b.minPrice;
      }
      return collator.compare(productName(a, locale), productName(b, locale));
    });

  const counties = [...catalog.counties].sort((a, b) =>
    new Intl.Collator("ro").compare(a.name, b.name),
  );
  const activeCounty = countyId != null ? catalog.countyById.get(countyId) ?? null : null;
  const filtersOn = Boolean(query || category || countyId);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight">{d.directory.title}</h1>
        <p className="mt-1 max-w-2xl text-sm opacity-70">{d.directory.subtitle}</p>
      </header>

      {/* A plain GET form: the URL ends up holding the whole filter state, so
          it is shareable, bookmarkable and survives a back button. */}
      <form method="get" className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder={d.directory.searchPlaceholder}
          aria-label={d.common.search}
          className="rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/20 dark:bg-black/30"
        />
        {category && <input type="hidden" name="category" value={category} />}
        <select
          name="county"
          defaultValue={countyId ?? ""}
          aria-label={d.directory.filterByCounty}
          className="rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm outline-none dark:border-white/20 dark:bg-black/30"
        >
          <option value="">{d.directory.allCounties}</option>
          {counties.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="sort"
          defaultValue={sort}
          aria-label={d.directory.sortBy}
          className="rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm outline-none dark:border-white/20 dark:bg-black/30"
        >
          <option value="name">{d.directory.sortName}</option>
          <option value="price">{d.directory.sortPrice}</option>
          <option value="producers">{d.directory.sortProducers}</option>
        </select>
        <button className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700">
          {d.common.search}
        </button>
      </form>

      <nav className="mb-6 flex flex-wrap items-center gap-2">
        <CategoryPill
          href={hrefWith(params, { category: undefined })}
          active={category === null}
          label={d.directory.allCategories}
        />
        {CATEGORIES.map((c) => (
          <CategoryPill
            key={c}
            href={hrefWith(params, { category: c })}
            active={category === c}
            label={d.categories[c]}
          />
        ))}
      </nav>

      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="opacity-60">
          {plural(locale, filtered.length, d.directory.resultCount, d.directory.resultCountPlural)}
          {activeCounty && (
            <span> · {fmt(d.directory.inCounty, { county: activeCounty.name }, locale)}</span>
          )}
        </p>
        {filtersOn && (
          <Link href="/directory" className="underline opacity-60 transition hover:opacity-100">
            {d.directory.clearFilters}
          </Link>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 p-12 text-center dark:border-white/20">
          <p className="font-medium">{d.directory.noResults}</p>
          <p className="mt-1 text-sm opacity-60">{d.directory.noResultsHint}</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                locale={locale}
                d={d}
                month={month}
                countyId={countyId}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

/** Keep the other filters when one of them changes. */
function hrefWith(current: Search, patch: Partial<Record<keyof Search, string | undefined>>): string {
  const next = new URLSearchParams();
  const merged = { ...current, ...patch };
  for (const [key, value] of Object.entries(merged)) {
    if (value) next.set(key, String(value));
  }
  const query = next.toString();
  return query ? `/directory?${query}` : "/directory";
}

function CategoryPill({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3.5 py-1.5 text-sm transition ${
        active
          ? "bg-emerald-600 text-white"
          : "border border-black/10 opacity-70 hover:opacity-100 dark:border-white/15"
      }`}
    >
      {label}
    </Link>
  );
}

function ProductCard({
  product,
  locale,
  d,
  month,
  countyId,
}: {
  product: ProductSummary;
  locale: Locale;
  d: Dictionary;
  month: number;
  countyId: number | null;
}) {
  const label = productName(product, locale);
  const yearRound = product.seasonMonths.length === 0;
  const inSeason = yearRound || product.seasonMonths.includes(month);

  const href = countyId != null
    ? `/directory/${product.slug}?county=${countyId}`
    : `/directory/${product.slug}`;

  return (
    <Link
      href={href}
      className="flex h-full flex-col rounded-2xl border border-black/10 bg-white/50 p-4 transition hover:border-emerald-600/40 hover:shadow-sm dark:border-white/15 dark:bg-white/5"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-medium leading-tight">{label}</h2>
        <CategoryDot category={product.category} />
      </div>

      <p className="mt-0.5 text-xs uppercase tracking-wide opacity-45">
        {d.categories[product.category as keyof typeof d.categories] ?? product.category}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {product.imported ? (
          <Badge tone="amber">{d.directory.imported}</Badge>
        ) : yearRound ? (
          <Badge tone="slate">{d.directory.yearRound}</Badge>
        ) : inSeason ? (
          <Badge tone="green">{d.directory.inSeason}</Badge>
        ) : (
          <Badge tone="slate">{d.directory.outOfSeason}</Badge>
        )}
      </div>

      <div className="mt-auto pt-4">
        {product.producerCount === 0 ? (
          <p className="text-sm opacity-50">{d.directory.noProducersYet}</p>
        ) : (
          <>
            <p className="text-sm font-medium tabular-nums">
              {product.minPrice != null && product.maxPrice != null
                ? product.minPrice === product.maxPrice
                  ? `${product.minPrice.toFixed(2)} ${d.common.perKg}`
                  : fmt(
                      d.directory.priceRange,
                      { low: product.minPrice.toFixed(2), high: product.maxPrice.toFixed(2) },
                      locale,
                    )
                : null}
            </p>
            <p className="mt-0.5 text-xs opacity-60">
              {plural(
                locale,
                product.producerCount,
                d.directory.producerCount,
                d.directory.producerCountPlural,
              )}
              {countyId == null && product.countyCount > 0 && (
                <>
                  {" · "}
                  {plural(
                    locale,
                    product.countyCount,
                    d.directory.coversCounties,
                    d.directory.coversCountiesPlural,
                  )}
                </>
              )}
            </p>
          </>
        )}
      </div>
    </Link>
  );
}

function Badge({ tone, children }: { tone: "green" | "amber" | "slate"; children: React.ReactNode }) {
  const tones = {
    green: "bg-emerald-600/12 text-emerald-700 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    slate: "bg-black/8 opacity-70 dark:bg-white/10",
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${tones[tone]}`}>{children}</span>
  );
}

/** A quiet colour cue so the eye can group a long grid without reading it. */
function CategoryDot({ category }: { category: string }) {
  const colours: Record<string, string> = {
    FRUIT: "bg-rose-400",
    VEGETABLE: "bg-emerald-500",
    GRAIN: "bg-amber-400",
    DAIRY: "bg-sky-400",
    OTHER: "bg-violet-400",
  };
  return (
    <span
      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${colours[category] ?? "bg-black/20"}`}
      aria-hidden
    />
  );
}
