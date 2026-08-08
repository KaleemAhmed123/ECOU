// Adding a producer.
//
// Products are not offered here. A farm with no city and no name cannot have a
// price list yet, and asking for both at once produces a form nobody finishes —
// so this page creates the profile and hands straight over to the edit page,
// where the listings editor is waiting.

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/i18n/server";
import { ProducerForm } from "@/components/admin/producer-form";
import { redirectIfNotAdmin } from "@/lib/admin-guard";
import { configuredDemoPhones } from "@/lib/phone";

export const dynamic = "force-dynamic";

export default async function NewProducerPage() {
  await redirectIfNotAdmin();
  const { d } = await getTranslations();

  const cities = await prisma.city.findMany({ include: { county: true } });

  return (
    <div className="max-w-2xl">
      <Link
        href="/admin/producers"
        className="inline-flex items-center gap-1.5 text-sm opacity-60 transition hover:opacity-100"
      >
        <span aria-hidden>←</span>
        {d.admin.producers.title}
      </Link>

      <h2 className="mb-4 mt-3 text-lg font-medium">{d.admin.producers.newProducer}</h2>

      <ProducerForm
        initial={{
          id: null,
          name: "",
          contactName: "",
          phone: "",
          type: "GROWER",
          cityId: null,
          isActive: true,
        }}
        cities={cities.map((c) => ({
          id: c.id,
          name: c.name,
          countyId: c.countyId,
          countyName: c.county.name,
        }))}
        demoPhones={configuredDemoPhones()}
      />
    </div>
  );
}
