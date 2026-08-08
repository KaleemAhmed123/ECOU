// One producer: profile, price list, and the messages they have been sent.
//
// The SMS history is on this page rather than only in the global log because
// this is where someone asks "has this farm actually heard from us?" — and
// because it is the reason the delete button refuses to delete.

import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/i18n/server";
import { LOCALE_TAGS, plural } from "@/lib/i18n";
import { deleteProducer } from "@/app/admin/actions";
import { ProducerForm } from "@/components/admin/producer-form";
import { ListingsEditor } from "@/components/admin/listings-editor";
import { DeleteButton } from "@/components/admin/delete-button";
import { redirectIfNotAdmin } from "@/lib/admin-guard";
import { configuredDemoPhones } from "@/lib/phone";

export const dynamic = "force-dynamic";

export default async function EditProducerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await redirectIfNotAdmin();
  const { id } = await params;
  const producerId = Number(id);
  if (!Number.isInteger(producerId)) notFound();

  const { locale, d } = await getTranslations();

  const [producer, cities, products, smsLogs] = await Promise.all([
    prisma.producer.findUnique({
      where: { id: producerId },
      include: {
        city: { include: { county: true } },
        listings: { include: { product: true }, orderBy: { product: { name: "asc" } } },
      },
    }),
    prisma.city.findMany({ include: { county: true } }),
    prisma.product.findMany({ orderBy: { name: "asc" } }),
    prisma.smsLog.findMany({
      where: { producerId },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  if (!producer) notFound();

  const time = (date: Date) =>
    new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div>
        <Link
          href="/admin/producers"
          className="inline-flex items-center gap-1.5 text-sm opacity-60 transition hover:opacity-100"
        >
          <span aria-hidden>←</span>
          {d.admin.producers.title}
        </Link>

        <h2 className="mb-4 mt-3 text-lg font-medium">{d.admin.producers.editProducer}</h2>

        <ProducerForm
          initial={{
            id: producer.id,
            name: producer.name,
            contactName: producer.contactName ?? "",
            phone: producer.phone,
            type: producer.type,
            cityId: producer.cityId,
            isActive: producer.isActive,
          }}
          cities={cities.map((c) => ({
            id: c.id,
            name: c.name,
            countyId: c.countyId,
            countyName: c.county.name,
          }))}
          demoPhones={configuredDemoPhones()}
        />

        <div className="mt-8 border-t border-black/10 pt-5 dark:border-white/10">
          <DeleteButton
            id={producer.id}
            action={deleteProducer}
            label={d.common.delete}
            confirmText={d.admin.producers.deleteConfirm}
            hint={d.admin.producers.deleteWarning}
          />
        </div>
      </div>

      <div className="grid gap-8">
        <ListingsEditor
          producerId={producer.id}
          listings={producer.listings.map((l) => ({
            id: l.id,
            productId: l.productId,
            product: { id: l.product.id, name: l.product.name, nameRo: l.product.nameRo },
            pricePerKg: l.pricePerKg,
            stockKg: l.stockKg,
            status: l.status,
          }))}
          products={products.map((p) => ({ id: p.id, name: p.name, nameRo: p.nameRo }))}
        />

        <section>
          <h3 className="text-sm font-medium">{d.admin.smsLog}</h3>
          {smsLogs.length === 0 ? (
            <p className="mt-2 text-sm opacity-55">
              {d.admin.producers.lastTexted}: {d.admin.producers.never}
            </p>
          ) : (
            <>
              <p className="mt-0.5 text-xs opacity-60">
                {plural(
                  locale,
                  smsLogs.length,
                  d.admin.producers.messagesSent,
                  d.admin.producers.messagesSentPlural,
                )}
              </p>
              <ul className="mt-2 divide-y divide-black/5 overflow-hidden rounded-xl border border-black/10 text-sm dark:divide-white/10 dark:border-white/15">
                {smsLogs.map((log) => (
                  <li key={log.id} className="px-3 py-2">
                    <div className="flex items-baseline justify-between gap-3 text-xs opacity-55">
                      <span>{time(log.createdAt)}</span>
                      <span>
                        {log.provider} · {log.status.toLowerCase()}
                      </span>
                    </div>
                    <p className="mt-0.5">{log.body}</p>
                    {log.error && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">{log.error}</p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
