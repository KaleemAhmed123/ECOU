// One producer, and everything they sell.
//
// This page exists because of a question the review screen provokes: the buyer
// is one tap from having three strangers texted their phone number, and "Ferma
// Florea · Timișoara · 3.18 lei/kg" is not enough to answer "who is that?".
// So each name on that screen links here, to the same farm read as a stall — a
// price list, a place, and whether they grow it or truck it in.
//
// No phone number, here or in the query that builds it. The buyer gets names,
// places and prices; the farmer gets the buyer's number and decides whether to
// call. That direction is the product.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getProducerDetail } from "@/lib/directory";
import { productName } from "@/lib/product-label";
import { getTranslations } from "@/lib/i18n/server";
import { fmt, plural } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type Params = { id: string };

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { id } = await params;
  const parsed = parseId(id);
  const producer = parsed == null ? null : await getProducerDetail(parsed);
  return { title: producer ? `${producer.name} · Ecou` : "Ecou" };
}

export default async function ProducerPage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  const parsed = parseId(id);
  if (parsed == null) notFound();

  const producer = await getProducerDetail(parsed);
  if (!producer) notFound();

  const { locale, d } = await getTranslations();
  const month = new Date().getMonth() + 1;

  const prices = producer.listings.map((l) => l.pricePerKg);
  const low = prices.length ? Math.min(...prices) : null;
  const high = prices.length ? Math.max(...prices) : null;
  const collator = new Intl.Collator(locale === "ro" ? "ro" : "en");
  const listings = [...producer.listings].sort((a, b) =>
    collator.compare(productName(a, locale), productName(b, locale)),
  );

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
        <p className="text-xs uppercase tracking-wide opacity-45">
          {producer.type === "DISTRIBUTOR" ? d.directory.distributor : d.directory.grower}
        </p>
        <h1 className="mt-0.5 text-3xl font-semibold tracking-tight">{producer.name}</h1>
        <p className="mt-1 text-sm opacity-55">
          {producer.cityName} · {producer.countyName}
          {producer.contactName && <> · {producer.contactName}</>}
        </p>

        {/* Said plainly, because a buyer looking at a stranger's price list
            wonders what happens next and whether their number is about to be
            handed out to everyone on it. */}
        <p className="mt-4 rounded-lg bg-black/5 px-3 py-2 text-xs opacity-70 dark:bg-white/10">
          {d.producer.contactNote}
        </p>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={d.producer.statProducts} value={String(producer.listings.length)} />
        <Stat
          label={d.directory.cheapest}
          value={low != null ? `${low.toFixed(2)} ${d.common.perKg}` : "—"}
        />
        <Stat
          label={d.producer.statArea}
          value={producer.countyName}
        />
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-medium">
          {plural(
            locale,
            producer.listings.length,
            d.producer.sellsCount,
            d.producer.sellsCountPlural,
          )}
        </h2>

        {listings.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-black/15 p-10 text-center text-sm opacity-60 dark:border-white/20">
            {d.producer.nothingListed}
          </p>
        ) : (
          <ul className="divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 dark:divide-white/10 dark:border-white/15">
            {listings.map((l) => {
              const yearRound = l.seasonMonths.length === 0;
              const inSeason = yearRound || l.seasonMonths.includes(month);
              return (
                <li key={l.productId}>
                  <Link
                    href={`/directory/${l.slug}`}
                    className="flex items-center justify-between gap-4 px-4 py-3 transition hover:bg-black/[0.03] dark:hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {productName(l, locale)}
                        {l.imported && (
                          <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-normal text-amber-700 dark:text-amber-400">
                            {d.directory.imported}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 truncate text-sm opacity-55">
                        {d.categories[l.category as keyof typeof d.categories] ?? l.category}
                        {!l.imported && (
                          <>
                            {" · "}
                            {yearRound
                              ? d.directory.yearRound
                              : inSeason
                                ? d.directory.inSeason
                                : d.directory.outOfSeason}
                          </>
                        )}
                      </p>
                    </div>
                    <p className="shrink-0 tabular-nums">
                      <span className="font-medium">{l.pricePerKg.toFixed(2)}</span>{" "}
                      <span className="text-sm opacity-60">{d.common.perKg}</span>
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {high != null && low != null && high !== low && (
          <p className="mt-2 text-xs opacity-50">
            {fmt(d.directory.priceRange, { low: low.toFixed(2), high: high.toFixed(2) }, locale)}
          </p>
        )}
      </section>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-black/10 p-3 dark:border-white/15">
      <div className="truncate text-xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs capitalize opacity-55">{label}</div>
    </div>
  );
}
