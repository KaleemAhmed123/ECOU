"use server";

// Everything the admin can change.
//
// Three rules hold across all of it:
//
//  1. Every action re-checks the admin cookie. A server action is a public
//     endpoint with a generated id; the layout guard decides what a person
//     sees, not what a POST can do.
//  2. Nothing trusts the form. Ids are looked up, phone numbers go through the
//     same normaliser the seed asserts against, and prices are bounded — the
//     admin is a person in a hurry, not an attacker, and the failure this
//     prevents is a fat-fingered price that quietly wrecks the demo.
//  3. Any write that changes the catalogue invalidates the cached copy. The
//     catalogue is what the extraction prompt is built from, so a product added
//     here has to be a product the model can return before the next request.
//
// Known limit, written down rather than papered over: `invalidateCatalog()`
// clears the cache in *this* process. One instance, which is what a POC runs,
// is correct. Behind a load balancer the other instances keep a stale catalogue
// until their own next cold start — the fix is a shared cache or a short TTL,
// and it is not worth adding before there is a second instance.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { invalidateCatalog } from "@/lib/catalog";
import { requireAdmin } from "@/lib/admin-guard";
import { configuredDemoPhones, normalizeProducerPhone } from "@/lib/phone";
import { slugify } from "@/lib/slug";
import { getTranslations } from "@/lib/i18n/server";

export type ActionState = { ok: boolean; error?: string; id?: number };

const OK: ActionState = { ok: true };

/** Prisma's unique-constraint code, which is the only DB error worth naming. */
function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "P2002";
}

const text = (form: FormData, key: string): string => String(form.get(key) ?? "").trim();
const num = (form: FormData, key: string): number | null => {
  const raw = text(form, key);
  if (!raw) return null;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

// ------------------------------------------------------------------ producers

const ProducerInput = z.object({
  id: z.number().int().positive().nullable(),
  name: z.string().min(2).max(120),
  contactName: z.string().max(80).nullable(),
  phone: z.string().min(1),
  type: z.enum(["GROWER", "DISTRIBUTOR"]),
  cityId: z.number().int().positive(),
  isActive: z.boolean(),
});

export async function saveProducer(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const { d } = await getTranslations();

  const parsed = ProducerInput.safeParse({
    id: num(form, "id"),
    name: text(form, "name"),
    contactName: text(form, "contactName") || null,
    phone: text(form, "phone"),
    type: text(form, "type") || "GROWER",
    cityId: num(form, "cityId"),
    isActive: form.get("isActive") === "on",
  });

  if (!parsed.success) {
    return { ok: false, error: d.errors.malformed };
  }
  const input = parsed.data;

  // Producers are Romanian farms by definition — unlike the buyer's number,
  // which may be foreign while testing, this one is held to Romanian rules.
  // The single exception is DEMO_PHONE_NUMBER: the handset that has to ring
  // during the demo belongs to whoever is running it, and adding it here beats
  // reseeding the whole database to change one row.
  const phone = normalizeProducerPhone(input.phone, configuredDemoPhones());
  if (!phone.valid || !phone.isMobile) {
    return { ok: false, error: phone.reason ?? d.errors.badPhone };
  }

  const city = await prisma.city.findUnique({ where: { id: input.cityId } });
  if (!city) return { ok: false, error: d.errors.malformed };

  const data = {
    name: input.name,
    contactName: input.contactName,
    phone: phone.e164!,
    type: input.type,
    cityId: city.id,
    // Never taken from the form: the county is a fact about the city, and
    // letting the two disagree would break every match query silently.
    countyId: city.countyId,
    isActive: input.isActive,
  };

  try {
    const saved = input.id
      ? await prisma.producer.update({ where: { id: input.id }, data })
      : await prisma.producer.create({ data });

    revalidatePath("/admin/producers");
    revalidatePath("/directory");
    return { ok: true, id: saved.id };
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: d.admin.producers.duplicatePhone };
    console.error("[admin/saveProducer]", err);
    return { ok: false, error: d.admin.producers.saveFailed };
  }
}

export async function deleteProducer(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { d } = await getTranslations();

  const id = num(form, "id");
  if (id == null) return { ok: false, error: d.errors.malformed };

  try {
    // SmsLog cascades with the producer, so deleting one who has been texted
    // would erase the proof that the message was ever sent — and the SRS asks
    // for that log specifically. A producer with history is retired by
    // unticking "active", never deleted; the UI offers that instead.
    const texted = await prisma.smsLog.count({ where: { producerId: id } });
    if (texted > 0) {
      await prisma.producer.update({ where: { id }, data: { isActive: false } });
      revalidatePath("/admin/producers");
      revalidatePath("/directory");
      return { ok: false, error: d.admin.producers.deleteBlocked };
    }

    // Listings cascade. Nothing else references this row.
    await prisma.producer.delete({ where: { id } });
    revalidatePath("/admin/producers");
    revalidatePath("/directory");
    return OK;
  } catch (err) {
    console.error("[admin/deleteProducer]", err);
    return { ok: false, error: d.admin.producers.saveFailed };
  }
}

// There is deliberately no separate "toggle active" action. Every exported
// server action is a public endpoint, so an unused one is attack surface for no
// benefit — the active flag is a checkbox on the producer form and goes through
// `saveProducer` with everything else.

// ------------------------------------------------------------------- listings

/**
 * 1000 lei/kg is far above anything real — saffron is the only produce that
 * gets close and it is not in this catalogue. The bound exists to catch a
 * misplaced decimal point, not to express a business rule.
 */
const MAX_PRICE = 1000;

const ListingInput = z.object({
  id: z.number().int().positive().nullable(),
  producerId: z.number().int().positive(),
  productId: z.number().int().positive(),
  pricePerKg: z.number().positive().max(MAX_PRICE),
  stockKg: z.number().min(0).max(10_000_000).nullable(),
  status: z.enum(["AVAILABLE", "OUT_OF_STOCK", "SEASONAL_OFF"]),
});

export async function saveListing(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { d } = await getTranslations();

  const parsed = ListingInput.safeParse({
    id: num(form, "id"),
    producerId: num(form, "producerId"),
    productId: num(form, "productId"),
    pricePerKg: num(form, "pricePerKg"),
    stockKg: num(form, "stockKg"),
    status: text(form, "status") || "AVAILABLE",
  });

  if (!parsed.success) return { ok: false, error: d.errors.malformed };
  const input = parsed.data;

  const data = {
    producerId: input.producerId,
    productId: input.productId,
    pricePerKg: input.pricePerKg,
    stockKg: input.stockKg,
    status: input.status,
  };

  try {
    if (input.id) {
      await prisma.producerListing.update({ where: { id: input.id }, data });
    } else {
      // Upsert rather than create: the natural reaction to "that producer
      // already lists that product" is to fix the price, so do that instead of
      // showing an error the admin then has to act on.
      await prisma.producerListing.upsert({
        where: {
          producerId_productId: { producerId: input.producerId, productId: input.productId },
        },
        create: data,
        update: { pricePerKg: data.pricePerKg, stockKg: data.stockKg, status: data.status },
      });
    }

    revalidatePath(`/admin/producers/${input.producerId}`);
    revalidatePath("/directory");
    return OK;
  } catch (err) {
    console.error("[admin/saveListing]", err);
    return { ok: false, error: d.admin.producers.saveFailed };
  }
}

export async function deleteListing(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { d } = await getTranslations();

  const id = num(form, "id");
  const producerId = num(form, "producerId");
  if (id == null) return { ok: false, error: d.errors.malformed };

  try {
    await prisma.producerListing.delete({ where: { id } });
    if (producerId != null) revalidatePath(`/admin/producers/${producerId}`);
    revalidatePath("/directory");
    return OK;
  } catch (err) {
    console.error("[admin/deleteListing]", err);
    return { ok: false, error: d.admin.producers.saveFailed };
  }
}

// ------------------------------------------------------------------- products

const ProductInput = z.object({
  id: z.number().int().positive().nullable(),
  name: z.string().min(2).max(80),
  nameRo: z.string().max(80),
  slug: z.string().max(60),
  category: z.enum(["FRUIT", "VEGETABLE", "GRAIN", "DAIRY", "OTHER"]),
  aliases: z.array(z.string().min(1).max(60)).max(30),
  imported: z.boolean(),
  seasonMonths: z.array(z.number().int().min(1).max(12)).max(12),
});

export async function saveProduct(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { d } = await getTranslations();

  const name = text(form, "name");
  const rawSlug = text(form, "slug");

  const parsed = ProductInput.safeParse({
    id: num(form, "id"),
    name,
    nameRo: text(form, "nameRo"),
    slug: slugify(rawSlug || name),
    category: text(form, "category") || "OTHER",
    aliases: text(form, "aliases")
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean)
      // The alias list goes verbatim into the extraction prompt, so a runaway
      // paste would quietly eat the context window.
      .slice(0, 30),
    imported: form.get("imported") === "on",
    seasonMonths: form
      .getAll("season")
      .map((m) => Number(m))
      .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12),
  });

  if (!parsed.success || !parsed.data.slug) {
    return { ok: false, error: d.errors.malformed };
  }
  const input = parsed.data;

  const data = {
    name: input.name,
    nameRo: input.nameRo,
    slug: input.slug,
    category: input.category,
    aliases: input.aliases,
    imported: input.imported,
    // An imported product has no Romanian season by definition — storing one
    // would render a season strip for something grown on another continent.
    seasonMonths: input.imported ? [] : input.seasonMonths.sort((a, b) => a - b),
  };

  try {
    const saved = input.id
      ? await prisma.product.update({ where: { id: input.id }, data })
      : await prisma.product.create({ data });

    invalidateCatalog();
    revalidatePath("/admin/products");
    revalidatePath("/directory");
    return { ok: true, id: saved.id };
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: d.admin.products.duplicateName };
    console.error("[admin/saveProduct]", err);
    return { ok: false, error: d.admin.producers.saveFailed };
  }
}

export async function deleteProduct(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { d } = await getTranslations();

  const id = num(form, "id");
  if (id == null) return { ok: false, error: d.errors.malformed };

  try {
    // BuyerRequest.productId is optional and not cascaded, so past requests
    // survive with a null product rather than vanishing from the history.
    await prisma.product.delete({ where: { id } });

    invalidateCatalog();
    revalidatePath("/admin/products");
    revalidatePath("/directory");
    return OK;
  } catch (err) {
    console.error("[admin/deleteProduct]", err);
    return { ok: false, error: d.admin.producers.saveFailed };
  }
}
