import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/i18n/server";
import { fmt, plural } from "@/lib/i18n";
import { productName } from "@/lib/product-label";
import { deleteProduct } from "@/app/admin/actions";
import { ProductForm } from "@/components/admin/product-form";
import { DeleteButton } from "@/components/admin/delete-button";
import { redirectIfNotAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await redirectIfNotAdmin();
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isInteger(productId)) notFound();

  const { locale, d } = await getTranslations();

  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: { _count: { select: { listings: true } } },
  });
  if (!product) notFound();

  const inUse = product._count.listings;

  return (
    <div className="max-w-2xl">
      <Link
        href="/admin/products"
        className="inline-flex items-center gap-1.5 text-sm opacity-60 transition hover:opacity-100"
      >
        <span aria-hidden>←</span>
        {d.admin.products.title}
      </Link>

      <div className="mb-4 mt-3 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-medium">{d.admin.products.editProduct}</h2>
        <Link
          href={`/directory/${product.slug}`}
          className="text-sm underline opacity-60 transition hover:opacity-100"
        >
          {d.directory.viewProducers} →
        </Link>
      </div>

      <p className="mb-4 text-sm opacity-60">
        {plural(
          locale,
          inUse,
          d.admin.products.listingCount,
          d.admin.products.listingCountPlural,
        )}
        {" · "}
        {productName(product, locale)}
      </p>

      <ProductForm
        initial={{
          id: product.id,
          name: product.name,
          nameRo: product.nameRo,
          slug: product.slug,
          category: product.category,
          aliases: product.aliases,
          imported: product.imported,
          seasonMonths: product.seasonMonths,
        }}
      />

      <div className="mt-8 border-t border-black/10 pt-5 dark:border-white/10">
        {/* Deleting a product deletes every producer's listing for it, which is
            a much larger action than the button suggests — so the count is
            spelled out next to it rather than only inside the confirm dialog. */}
        {inUse > 0 && (
          <p className="mb-2 max-w-md rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            {fmt(d.admin.products.inUseWarning, { count: inUse }, locale)}
          </p>
        )}
        <DeleteButton
          id={product.id}
          action={deleteProduct}
          label={d.common.delete}
          confirmText={d.admin.products.deleteConfirm}
        />
      </div>
    </div>
  );
}
