// One product, and everyone who sells it.
//
// This page is where the two doors meet: a buyer who came in through the
// catalogue rather than the microphone can read the prices, pick their county,
// and then hand off to the same confirmation screen the voice flow ends at. The
// "request this" link carries the product and county forward so they do not
// re-enter what they just clicked.
//
// Phone numbers are not on this page and are not in the query that builds it.
// The buyer gets names, places and prices; the farmer gets the buyer's number.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getProductDetail } from "@/lib/directory";
import { productName, productNameLower } from "@/lib/product-label";
import { getTranslations } from "@/lib/i18n/server";
import { fmt } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type Params = { slug: string };
type Search = { county?: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { locale } = await getTranslations();
  const detail = await getProductDetail(slug);
  if (!detail) return { title: "Ecou" };
  return { title: `${productName(detail.product, locale)} · Ecou` };
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  const { slug } = await params;
  const { county } = await searchParams;
  const { locale, d } = await getTranslations();

  const countyId = county && Number.isFinite(Number(county)) ? Number(county) : null;
  const detail = await getProductDetail(slug, { countyId });
  if (!detail) notFound();

  const { product, producers, counties } = detail;
  const label = productName(product, locale);
  const month = new Date().getMonth() + 1;
  const yearRound = product.seasonMonths.length === 0;
  const inSeason = yearRound || product.seasonMonths.includes(month);

  const totalProducers = counties.reduce((sum, c) => sum + c.count, 0);
  const prices = producers.map((p) => p.pricePerKg);
  const low = prices.length ? Math.min(...prices) : null;
  const high = prices.length ? Math.max(...prices) : null;
  const growers = producers.filter((p) => p.type === "GROWER").length;
  const distributors = producers.length - growers;

  const requestHref = `/?product=${product.id}${countyId != null ? `&county=${countyId}` : ""}`;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        href="/directory"
        className="inline-flex items-center gap-1.5 text-sm opacity-60 transition hover:opacity-100"
      >
        <span aria-hidden>←</span>
        {d.directory.backToDirectory}
      </Link>

      <header className="mt-4 rounded-2xl border border-black/10 bg-white/50 p-6 dark:border-white/15 dark:bg-white/5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide opacity-45">
              {d.categories[product.category as keyof typeof d.categories] ?? product.category}
            </p>
            <h1 className="mt-0.5 text-3xl font-semibold tracking-tight">{label}</h1>
            {/* The other language's name is shown rather than hidden: markets
                are bilingual and a buyer double-checking "is mere apples?"
                should not have to switch the interface to find out. */}
            <p className="mt-1 text-sm opacity-55">
              {locale === "ro" ? product.name : product.nameRo || product.name}
            </p>
          </div>

          <Link
            href={requestHref}
            className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            {d.directory.requestThis}
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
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

        <p className="mt-3 text-xs opacity-60">{d.directory.requestThisHint}</p>
        {product.imported && (
          <p className="mt-1 text-xs opacity-60">{d.directory.importedNote}</p>
        )}

        {product.aliases.length > 0 && (
          <p className="mt-3 text-xs opacity-55">
            <span className="opacity-70">{d.directory.aliasesLabel}: </span>
            {product.aliases.join(", ")}
          </p>
        )}
      </header>

      {!yearRound && !product.imported && (
        <section className="mt-4">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide opacity-50">
            {d.directory.seasonLabel}
          </h2>
          <ol className="flex gap-1">
            {d.months.map((name, index) => {
              const m = index + 1;
              const active = product.seasonMonths.includes(m);
              return (
                <li
                  key={name}
                  title={name}
                  aria-label={name}
                  className={`flex h-9 flex-1 items-center justify-center rounded-lg text-[11px] font-medium capitalize transition ${
                    active
                      ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400"
                      : "bg-black/5 opacity-40 dark:bg-white/10"
                  } ${m === month ? "ring-2 ring-emerald-600/50" : ""}`}
                >
                  {name.slice(0, 3)}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label={d.directory.statProducers}
          value={String(countyId != null ? producers.length : totalProducers)}
        />
        <Stat
          label={d.directory.cheapest}
          value={low != null ? `${low.toFixed(2)} ${d.common.perKg}` : "—"}
        />
        <Stat label={d.directory.growers} value={String(growers)} />
        <Stat label={d.directory.distributors} value={String(distributors)} />
      </section>

      {counties.length > 1 && (
        <nav className="mt-6 flex flex-wrap gap-2">
          <FilterPill href={`/directory/${slug}`} active={countyId === null} label={d.directory.allCounties} />
          {counties.map((c) => (
            <FilterPill
              key={c.id}
              href={`/directory/${slug}?county=${c.id}`}
              active={countyId === c.id}
              label={`${c.name} (${c.count})`}
            />
          ))}
        </nav>
      )}

      <section className="mt-4">
        <h2 className="mb-2 text-sm font-medium">
          {fmt(d.directory.producersFor, { product: productNameLower(product, locale) }, locale)}
        </h2>

        {producers.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-black/15 p-10 text-center text-sm opacity-60 dark:border-white/20">
            {fmt(
              d.directory.noProducersFor,
              { product: productNameLower(product, locale) },
              locale,
            )}
          </p>
        ) : (
          <ul className="divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 dark:divide-white/10 dark:border-white/15">
            {producers.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/directory/producers/${p.id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3 transition hover:bg-black/[0.03] dark:hover:bg-white/5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="mt-0.5 truncate text-sm opacity-60">
                      {p.cityName} · {p.countyName}
                      {" · "}
                      <span className="opacity-80">
                        {p.type === "DISTRIBUTOR" ? d.directory.distributor : d.directory.grower}
                      </span>
                    </p>
                  </div>
                  <p className="shrink-0 tabular-nums">
                    <span className="font-medium">{p.pricePerKg.toFixed(2)}</span>{" "}
                    <span className="text-sm opacity-60">{d.common.perKg}</span>
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {high != null && low != null && high !== low && (
          <p className="mt-2 text-xs opacity-50">
            {fmt(
              d.directory.priceRange,
              { low: low.toFixed(2), high: high.toFixed(2) },
              locale,
            )}
          </p>
        )}
      </section>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-black/10 p-3 dark:border-white/15">
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs capitalize opacity-55">{label}</div>
    </div>
  );
}

function FilterPill({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3 py-1.5 text-sm transition ${
        active
          ? "bg-emerald-600 text-white"
          : "border border-black/10 opacity-70 hover:opacity-100 dark:border-white/15"
      }`}
    >
      {label}
    </Link>
  );
}

function Badge({ tone, children }: { tone: "green" | "amber" | "slate"; children: React.ReactNode }) {
  const tones = {
    green: "bg-emerald-600/12 text-emerald-700 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    slate: "bg-black/8 opacity-70 dark:bg-white/10",
  };
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tones[tone]}`}>{children}</span>;
}
