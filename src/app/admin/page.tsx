// The overview: what has happened, rather than what can be changed.
//
// What this screen is actually for during a demo — showing the client that the
// SMS really went out, to whom, and what it said. Everything editable lives
// behind the Producers and Products tabs.

import { prisma } from "@/lib/prisma";
import { segmentCount } from "@/lib/sms/message";
import { productName } from "@/lib/product-label";
import { isAdmin } from "@/lib/admin-guard";
import { getTranslations } from "@/lib/i18n/server";
import { fmt, LOCALE_TAGS } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function AdminOverview() {
  // This page cannot redirect — it is the one the login form lives on. It
  // renders nothing instead, so the layout's password prompt is all there is
  // and no query runs for a visitor who has not signed in.
  if (!(await isAdmin())) return null;

  const { locale, d } = await getTranslations();

  const [requests, logs, producerCount, listingCount, smsCount, productCount] = await Promise.all([
    prisma.buyerRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { product: true, city: true, county: true },
    }),
    prisma.smsLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { producer: { include: { city: true } } },
    }),
    prisma.producer.count(),
    prisma.producerListing.count(),
    prisma.smsLog.count(),
    prisma.product.count(),
  ]);

  const time = (date: Date) =>
    new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);

  return (
    <>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={d.admin.statProducers} value={producerCount} />
        <Stat label={d.admin.statProducts} value={productCount} />
        <Stat label={d.admin.statListings} value={listingCount} />
        <Stat label={d.admin.statSms} value={smsCount} />
      </div>

      <Section title={d.admin.recentRequests}>
        {requests.length === 0 ? (
          <Empty>{d.admin.noRequests}</Empty>
        ) : (
          <Table
            head={[
              d.admin.colWhen,
              d.admin.colStatus,
              d.admin.colHeard,
              d.admin.colResolved,
              d.admin.colMatched,
            ]}
          >
            {requests.map((r) => (
              <tr key={r.id} className="border-t border-black/5 align-top dark:border-white/10">
                <Td className="whitespace-nowrap opacity-60">{time(r.createdAt)}</Td>
                <Td>
                  <StatusPill status={r.status} />
                </Td>
                <Td className="max-w-xs italic opacity-75">
                  {/* Tagged with the language it was spoken in, so a screen
                      reader does not read Romanian with English phonemes. */}
                  <span lang={r.language}>{r.transcript || "—"}</span>
                </Td>
                <Td>
                  {r.product ? productName(r.product, locale) : "—"}
                  {r.quantity != null && ` · ${r.quantity} ${r.unit ?? ""}`}
                  {r.quantityKg != null && r.unit !== "kg" && (
                    <span className="opacity-60"> ({r.quantityKg} kg)</span>
                  )}
                  <br />
                  <span className="opacity-60">
                    {r.city?.name ?? r.county?.name ?? d.admin.noLocation}
                  </span>
                </Td>
                <Td className="tabular-nums">{r.matchedCount}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title={d.admin.smsLog}>
        {logs.length === 0 ? (
          <Empty>{d.admin.noSms}</Empty>
        ) : (
          <Table
            head={[
              d.admin.colWhen,
              d.admin.colTo,
              d.admin.colProducer,
              d.admin.colVia,
              d.admin.colStatus,
              d.admin.colBody,
            ]}
          >
            {logs.map((l) => {
              const { segments, encoding } = segmentCount(l.body);
              return (
                <tr key={l.id} className="border-t border-black/5 align-top dark:border-white/10">
                  <Td className="whitespace-nowrap opacity-60">{time(l.createdAt)}</Td>
                  <Td className="whitespace-nowrap tabular-nums">{l.toPhone}</Td>
                  <Td>
                    {l.producer.name}
                    <br />
                    <span className="opacity-60">{l.producer.city.name}</span>
                  </Td>
                  <Td>{l.provider}</Td>
                  <Td>
                    <StatusPill status={l.status} />
                    {l.error && <div className="mt-1 text-xs text-red-600">{l.error}</div>}
                  </Td>
                  <Td className="max-w-sm">
                    {l.body}
                    <div className="mt-1 text-xs opacity-50">
                      {fmt(
                        segments === 1 ? d.admin.segments : d.admin.segmentsPlural,
                        { chars: l.body.length, segments, encoding },
                        locale,
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-black/10 p-4 dark:border-white/15">
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm opacity-60">{label}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-2 text-sm font-medium uppercase tracking-wide opacity-50">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-black/15 p-6 text-center text-sm opacity-60 dark:border-white/20">
      {children}
    </p>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-black/10 dark:border-white/15">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide opacity-50">
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-2 ${className}`}>{children}</td>;
}

function StatusPill({ status }: { status: string }) {
  const good = ["DISPATCHED", "SENT", "DELIVERED", "VALIDATED", "CONFIRMED"].includes(status);
  const bad = ["FAILED", "NO_MATCH"].includes(status);
  const tone = good
    ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400"
    : bad
      ? "bg-red-500/15 text-red-700 dark:text-red-400"
      : "bg-black/10 dark:bg-white/15";
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${tone}`}>
      {status.toLowerCase().replace(/_/g, " ")}
    </span>
  );
}
