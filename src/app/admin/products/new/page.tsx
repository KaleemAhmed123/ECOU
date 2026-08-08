import Link from "next/link";
import { getTranslations } from "@/lib/i18n/server";
import { ProductForm } from "@/components/admin/product-form";
import { redirectIfNotAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  await redirectIfNotAdmin();
  const { d } = await getTranslations();

  return (
    <div className="max-w-2xl">
      <Link
        href="/admin/products"
        className="inline-flex items-center gap-1.5 text-sm opacity-60 transition hover:opacity-100"
      >
        <span aria-hidden>←</span>
        {d.admin.products.title}
      </Link>

      <h2 className="mb-4 mt-3 text-lg font-medium">{d.admin.products.newProduct}</h2>

      <ProductForm
        initial={{
          id: null,
          name: "",
          nameRo: "",
          slug: "",
          category: "FRUIT",
          aliases: [],
          imported: false,
          seasonMonths: [],
        }}
      />
    </div>
  );
}
