// The producer directory, as cards.
//
// Cards rather than a table because a producer is read as a unit — name, where,
// how many products, is it live — and a row that wide forces horizontal
// scrolling on the laptop this gets demoed from. The card also has room for the
// one number that matters operationally: how many messages this farm has been
// sent, which is the difference between "seeded" and "in use".

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/i18n/server";
import { plural } from "@/lib/i18n";
import { foldForSearch } from "@/lib/directory";
import { redirectIfNotAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

type Search = { q?: string; county?: string; status?: string };

export default async function ProducersPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await redirectIfNotAdmin();
  const params = await searchParams;
  const { locale, d } = await getTranslations();

  const query = (params.q ?? "").trim();
  const countyId = params.county && Number.isFinite(Number(params.county)) ? Number(params.county) : null;
  const status = params.status === "inactive" ? "inactive" : params.status === "active" ? "active" : null;

  const [producers, counties] = await Promise.all([
    prisma.producer.findMany({
      where: {
        ...(countyId != null ? { countyId } : {}),
        ...(status ? { isActive: status === "active" } : {}),
      },
      include: {
        city: true,
        county: true,
        _count: { select: { listings: true, smsLogs: true } },
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    prisma.county.findMany({ orderBy: { name: "asc" } }),
  ]);

  // Searched in memory, on the folded form, so "Ferma Popescu" is found by
  // "popescu" and a phone is found by the digits however they were typed.
  const needle = foldForSearch(query);
  const filtered = needle
    ? producers.filter((p) =>
        [p.name, p.contactName ?? "", p.phone, p.city.name, p.county.name].some((value) =>
          foldForSearch(value).includes(needle),
        ),
      )
    : producers;

  return (
    <>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">{d.admin.producers.title}</h2>
          <p className="mt-0.5 text-sm opacity-60">{d.admin.producers.subtitle}</p>
        </div>
        <Link
          href="/admin/producers/new"
          className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700"
        >
          {d.admin.producers.newProducer}
        </Link>
      </header>

      <form method="get" className="mb-5 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder={d.admin.producers.searchPlaceholder}
          aria-label={d.common.search}
          className={inputClass}
        />
        <select name="county" defaultValue={countyId ?? ""} aria-label={d.admin.producers.county} className={inputClass}>
          <option value="">{d.directory.allCounties}</option>
          {counties.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status ?? ""} aria-label={d.admin.producers.active} className={inputClass}>
          <option value="">{d.common.all}</option>
          <option value="active">{d.admin.producers.active}</option>
          <option value="inactive">{d.admin.producers.inactive}</option>
        </select>
        <button className="rounded-xl bg-black/80 px-4 py-2 text-sm font-medium text-white transition hover:bg-black dark:bg-white/90 dark:text-black">
          {d.common.search}
        </button>
      </form>

      <p className="mb-3 text-sm opacity-60">
        {plural(locale, filtered.length, d.directory.producerCount, d.directory.producerCountPlural)}
      </p>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-black/15 p-12 text-center text-sm opacity-60 dark:border-white/20">
          {producers.length === 0 ? d.admin.producers.emptyAll : d.admin.producers.empty}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <li key={p.id}>
              <Link
                href={`/admin/producers/${p.id}`}
                className={`flex h-full flex-col rounded-2xl border p-4 transition hover:border-emerald-600/40 hover:shadow-sm ${
                  p.isActive
                    ? "border-black/10 bg-white/50 dark:border-white/15 dark:bg-white/5"
                    : "border-dashed border-black/15 opacity-60 dark:border-white/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-medium leading-tight">{p.name}</h3>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                      p.type === "DISTRIBUTOR"
                        ? "bg-sky-500/15 text-sky-700 dark:text-sky-400"
                        : "bg-emerald-600/12 text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {p.type === "DISTRIBUTOR" ? d.directory.distributor : d.directory.grower}
                  </span>
                </div>

                <p className="mt-1 text-sm opacity-60">
                  {p.city.name} · {p.county.name}
                </p>
                <p className="mt-0.5 text-sm tabular-nums opacity-70">{p.phone}</p>
                {p.contactName && <p className="text-sm opacity-55">{p.contactName}</p>}

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-xs opacity-60">
                  <span>
                    {plural(
                      locale,
                      p._count.listings,
                      d.admin.producers.listingCount,
                      d.admin.producers.listingCountPlural,
                    )}
                  </span>
                  {!p.isActive && (
                    <span className="rounded-full bg-black/10 px-2 py-0.5 dark:bg-white/15">
                      {d.admin.producers.inactive}
                    </span>
                  )}
                  {p._count.smsLogs > 0 && (
                    <span>
                      {plural(
                        locale,
                        p._count.smsLogs,
                        d.admin.producers.messagesSent,
                        d.admin.producers.messagesSentPlural,
                      )}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const inputClass =
  "rounded-xl border border-black/15 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/20 dark:bg-black/30";
