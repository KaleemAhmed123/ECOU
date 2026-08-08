"use client";

// What a producer sells, and for how much.
//
// This is the part of the admin that actually decides matching: `findProducers`
// filters on listings with status AVAILABLE, so a producer with no rows here is
// invisible to every search no matter how complete their profile looks. The
// empty state says exactly that rather than being decorative.
//
// Each row is its own form and its own action. One big form would mean a single
// save button whose failure mode is "something on this screen is wrong" — with
// a row per listing, a bad price fails where the bad price is.

import { useActionState, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { deleteListing, saveListing, type ActionState } from "@/app/admin/actions";
import { productName } from "@/lib/product-label";
import { useI18n } from "@/components/i18n-provider";

export type ListingProduct = { id: number; name: string; nameRo: string };

export type ListingRowData = {
  id: number;
  productId: number;
  product: ListingProduct;
  pricePerKg: number;
  stockKg: number | null;
  status: "AVAILABLE" | "OUT_OF_STOCK" | "SEASONAL_OFF";
};

const EMPTY: ActionState = { ok: false };

export function ListingsEditor({
  producerId,
  listings,
  products,
}: {
  producerId: number;
  listings: ListingRowData[];
  products: ListingProduct[];
}) {
  const { d, locale } = useI18n();

  const taken = useMemo(() => new Set(listings.map((l) => l.productId)), [listings]);
  const available = useMemo(
    () =>
      products
        .filter((p) => !taken.has(p.id))
        .sort((a, b) =>
          new Intl.Collator(locale === "ro" ? "ro" : "en").compare(
            productName(a, locale),
            productName(b, locale),
          ),
        ),
    [products, taken, locale],
  );

  return (
    <section>
      <h3 className="text-sm font-medium">{d.admin.producers.listings}</h3>
      <p className="mt-0.5 text-xs opacity-60">{d.admin.producers.listingsHint}</p>

      {listings.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 p-4 text-sm text-amber-800 dark:text-amber-300">
          {d.admin.producers.noListings}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-black/5 overflow-hidden rounded-xl border border-black/10 dark:divide-white/10 dark:border-white/15">
          {listings.map((listing) => (
            <li key={listing.id} className="p-3">
              <ListingRow producerId={producerId} listing={listing} />
            </li>
          ))}
        </ul>
      )}

      {available.length > 0 && (
        <div className="mt-3 rounded-xl border border-black/10 p-3 dark:border-white/15">
          <AddListing producerId={producerId} products={available} />
        </div>
      )}
    </section>
  );
}

function ListingRow({ producerId, listing }: { producerId: number; listing: ListingRowData }) {
  const { d, locale } = useI18n();
  const [saveState, save] = useActionState(saveListing, EMPTY);
  const [deleteState, remove] = useActionState(deleteListing, EMPTY);

  const error = saveState.error ?? deleteState.error;

  return (
    <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_9rem_auto_auto]">
      <p className="min-w-0 truncate pb-2 text-sm font-medium">
        {productName(listing.product, locale)}
      </p>

      <form action={save} className="contents">
        <input type="hidden" name="id" value={listing.id} />
        <input type="hidden" name="producerId" value={producerId} />
        <input type="hidden" name="productId" value={listing.productId} />

        <SmallField label={d.admin.producers.price}>
          <input
            name="pricePerKg"
            type="number"
            step="0.01"
            min="0.01"
            max="1000"
            required
            defaultValue={listing.pricePerKg}
            className={smallInput}
          />
        </SmallField>

        <SmallField label={d.admin.producers.stock}>
          <input
            name="stockKg"
            type="number"
            step="1"
            min="0"
            defaultValue={listing.stockKg ?? ""}
            className={smallInput}
          />
        </SmallField>

        <SmallField label={d.admin.producers.listingStatus}>
          <select name="status" defaultValue={listing.status} className={smallInput}>
            <option value="AVAILABLE">{d.admin.listingStatus.AVAILABLE}</option>
            <option value="OUT_OF_STOCK">{d.admin.listingStatus.OUT_OF_STOCK}</option>
            <option value="SEASONAL_OFF">{d.admin.listingStatus.SEASONAL_OFF}</option>
          </select>
        </SmallField>

        <RowButton>{d.common.save}</RowButton>
      </form>

      <form action={remove}>
        <input type="hidden" name="id" value={listing.id} />
        <input type="hidden" name="producerId" value={producerId} />
        <RowButton danger>{d.common.delete}</RowButton>
      </form>

      {error && (
        <p className="col-span-full text-xs text-red-600 dark:text-red-400">{error}</p>
      )}
    </div>
  );
}

function AddListing({
  producerId,
  products,
}: {
  producerId: number;
  products: ListingProduct[];
}) {
  const { d, locale } = useI18n();
  const [state, add] = useActionState(saveListing, EMPTY);
  const [productId, setProductId] = useState<string>("");

  return (
    <form action={add} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_9rem_auto]">
      <input type="hidden" name="producerId" value={producerId} />

      <SmallField label={d.admin.producers.addListing}>
        <select
          name="productId"
          required
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          className={smallInput}
        >
          <option value="">{d.admin.producers.product}</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {productName(p, locale)}
            </option>
          ))}
        </select>
      </SmallField>

      <SmallField label={d.admin.producers.price}>
        <input
          name="pricePerKg"
          type="number"
          step="0.01"
          min="0.01"
          max="1000"
          required
          className={smallInput}
        />
      </SmallField>

      <SmallField label={d.admin.producers.stock}>
        <input name="stockKg" type="number" step="1" min="0" className={smallInput} />
      </SmallField>

      <SmallField label={d.admin.producers.listingStatus}>
        <select name="status" defaultValue="AVAILABLE" className={smallInput}>
          <option value="AVAILABLE">{d.admin.listingStatus.AVAILABLE}</option>
          <option value="OUT_OF_STOCK">{d.admin.listingStatus.OUT_OF_STOCK}</option>
          <option value="SEASONAL_OFF">{d.admin.listingStatus.SEASONAL_OFF}</option>
        </select>
      </SmallField>

      <RowButton primary>{d.common.add}</RowButton>

      {state.error && (
        <p className="col-span-full text-xs text-red-600 dark:text-red-400">{state.error}</p>
      )}
    </form>
  );
}

const smallInput =
  "w-full rounded-lg border border-black/15 bg-white px-2 py-1.5 text-sm outline-none transition focus:border-emerald-600 dark:border-white/20 dark:bg-black/30";

function SmallField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-wide opacity-50">{label}</span>
      {children}
    </label>
  );
}

function RowButton({
  children,
  danger,
  primary,
}: {
  children: React.ReactNode;
  danger?: boolean;
  primary?: boolean;
}) {
  const { pending } = useFormStatus();
  const tone = danger
    ? "border-red-500/30 text-red-700 hover:bg-red-500/10 dark:text-red-400"
    : primary
      ? "border-transparent bg-emerald-600 text-white hover:bg-emerald-700"
      : "border-black/15 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10";

  return (
    <button
      type="submit"
      disabled={pending}
      className={`h-[34px] rounded-lg border px-3 text-sm transition disabled:opacity-50 ${tone}`}
    >
      {children}
    </button>
  );
}
