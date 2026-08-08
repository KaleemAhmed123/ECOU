"use client";

// Editing the catalogue.
//
// This form has more reach than it looks. `aliases` is injected verbatim into
// the extraction prompt, so a word added here is a word the speech model can
// resolve on the next request — and a name removed here is a product buyers can
// no longer ask for by voice. The hints say so, because the person filling this
// in is thinking about a directory listing, not about a prompt.
//
// The season grid is twelve checkboxes rather than a month range: Romanian
// apples run August through March, which wraps the year end and cannot be
// expressed as "from" and "to" without an argument about which side wraps.

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { saveProduct, type ActionState } from "@/app/admin/actions";
import { useI18n } from "@/components/i18n-provider";

export type ProductValues = {
  id: number | null;
  name: string;
  nameRo: string;
  slug: string;
  category: "FRUIT" | "VEGETABLE" | "GRAIN" | "DAIRY" | "OTHER";
  aliases: string[];
  imported: boolean;
  seasonMonths: number[];
};

const CATEGORIES = ["FRUIT", "VEGETABLE", "GRAIN", "DAIRY", "OTHER"] as const;
const EMPTY: ActionState = { ok: false };

export function ProductForm({ initial }: { initial: ProductValues }) {
  const { d } = useI18n();
  const router = useRouter();

  const [state, formAction] = useActionState(
    async (prev: ActionState, form: FormData) => {
      const result = await saveProduct(prev, form);
      if (result.ok && result.id && initial.id == null) {
        router.push(`/admin/products/${result.id}`);
      }
      return result;
    },
    EMPTY,
  );

  // Imported produce has no Romanian season, so the grid is hidden rather than
  // shown as twelve boxes that would be discarded on save.
  const [imported, setImported] = useState(initial.imported);

  return (
    <form action={formAction} className="grid gap-4">
      {initial.id != null && <input type="hidden" name="id" value={initial.id} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={d.admin.products.name}>
          <input
            name="name"
            required
            minLength={2}
            maxLength={80}
            defaultValue={initial.name}
            placeholder="Apples"
            className={inputClass}
          />
        </Field>

        <Field label={d.admin.products.nameRo} hint={d.admin.products.nameRoHint}>
          <input
            name="nameRo"
            maxLength={80}
            defaultValue={initial.nameRo}
            placeholder="Mere"
            lang="ro"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={d.admin.products.slug} hint={d.admin.products.slugHint}>
          <input
            name="slug"
            maxLength={60}
            defaultValue={initial.slug}
            placeholder="apples"
            className={`${inputClass} font-mono`}
          />
        </Field>

        <Field label={d.admin.products.category}>
          <select name="category" defaultValue={initial.category} className={inputClass}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {d.categories[c]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label={d.admin.products.aliases} hint={d.admin.products.aliasesHint}>
        <textarea
          name="aliases"
          rows={2}
          defaultValue={initial.aliases.join(", ")}
          placeholder="apple, mere, măr, mar"
          className={inputClass}
        />
      </Field>

      <label className="flex items-start gap-3 rounded-xl border border-black/10 p-3 dark:border-white/15">
        <input
          type="checkbox"
          name="imported"
          checked={imported}
          onChange={(e) => setImported(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-emerald-600"
        />
        <span>
          <span className="block text-sm font-medium">{d.admin.products.imported}</span>
          <span className="block text-xs opacity-60">{d.admin.products.importedHint}</span>
        </span>
      </label>

      {!imported && (
        <fieldset>
          <legend className="text-sm font-medium">{d.admin.products.season}</legend>
          <p className="mb-2 text-xs opacity-60">{d.admin.products.seasonHint}</p>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {d.months.map((month, index) => {
              const value = index + 1;
              return (
                <label
                  key={month}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/10 px-2 py-1.5 text-xs capitalize transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <input
                    type="checkbox"
                    name="season"
                    value={value}
                    defaultChecked={initial.seasonMonths.includes(value)}
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                  {month.slice(0, 3)}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {state.error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {state.error}
        </p>
      )}
      {state.ok && initial.id != null && (
        <p className="rounded-lg bg-emerald-600/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
          {d.admin.products.updated}
        </p>
      )}

      <SubmitButton label={d.common.save} pendingLabel={d.common.saving} />
    </form>
  );
}

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="justify-self-start rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-60"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

const inputClass =
  "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/20 dark:bg-black/30";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs opacity-60">{hint}</span>}
    </label>
  );
}
