"use client";

// Creating and editing a producer.
//
// The phone field validates as you type against the same normaliser the server
// uses, and shows the E.164 form it will be stored as. That is not decoration:
// a producer row whose number is wrong is a farm that silently never receives
// anything, and nobody finds out until the client asks why nobody called back.
//
// County is displayed, never entered. It is a fact about the chosen city, and a
// form that let the two disagree would produce producers who match in one query
// and not another.

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { saveProducer, type ActionState } from "@/app/admin/actions";
import { normalizeProducerPhone, formatPhoneForDisplay } from "@/lib/phone";
import { useI18n } from "@/components/i18n-provider";

export type ProducerCity = { id: number; name: string; countyId: number; countyName: string };

export type ProducerValues = {
  id: number | null;
  name: string;
  contactName: string;
  phone: string;
  type: "GROWER" | "DISTRIBUTOR";
  cityId: number | null;
  isActive: boolean;
};

const EMPTY: ActionState = { ok: false };

export function ProducerForm({
  initial,
  cities,
  demoPhones = [],
}: {
  initial: ProducerValues;
  cities: ProducerCity[];
  /**
   * DEMO_PHONE_NUMBER, passed down because only NEXT_PUBLIC_* reaches the
   * browser. The numbers allowed to be non-Romanian; empty when unset, which
   * makes this form strictly Romanian again.
   */
  demoPhones?: string[];
}) {
  const { d } = useI18n();
  const router = useRouter();

  const [state, formAction] = useActionState(
    async (prev: ActionState, form: FormData) => {
      const result = await saveProducer(prev, form);
      // A new producer lands on its own edit page, because the next thing
      // anyone does after creating a farm is give it products to sell.
      if (result.ok && result.id && initial.id == null) {
        router.push(`/admin/producers/${result.id}`);
      }
      return result;
    },
    EMPTY,
  );

  const [phone, setPhone] = useState(initial.phone);
  const [cityId, setCityId] = useState<number | null>(initial.cityId);

  // Joined into a stable string so a fresh array on every server render does not
  // re-run the check on every keystroke for no reason.
  const demoKey = demoPhones.join(",");
  const phoneCheck = useMemo(() => normalizeProducerPhone(phone, demoKey), [phone, demoKey]);
  const phoneOk = phoneCheck.valid && phoneCheck.isMobile;
  // Worth saying out loud: a Romanian number is accepted because it is one, and
  // this one is accepted only because it is the demo handset.
  const isDemoNumber = phoneOk && phoneCheck.region !== "RO";

  const sortedCities = useMemo(
    () => [...cities].sort((a, b) => new Intl.Collator("ro").compare(a.name, b.name)),
    [cities],
  );
  const county = sortedCities.find((c) => c.id === cityId)?.countyName ?? null;

  return (
    <form action={formAction} className="grid gap-4">
      {initial.id != null && <input type="hidden" name="id" value={initial.id} />}

      <Field label={d.admin.producers.name}>
        <input
          name="name"
          required
          minLength={2}
          maxLength={120}
          defaultValue={initial.name}
          placeholder={d.admin.producers.namePlaceholder}
          className={inputClass}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={d.admin.producers.contactName} hint={d.common.optional}>
          <input
            name="contactName"
            maxLength={80}
            defaultValue={initial.contactName}
            placeholder={d.admin.producers.contactPlaceholder}
            className={inputClass}
          />
        </Field>

        <Field label={d.admin.producers.type}>
          <select name="type" defaultValue={initial.type} className={inputClass}>
            <option value="GROWER">{d.directory.grower}</option>
            <option value="DISTRIBUTOR">{d.directory.distributor}</option>
          </select>
        </Field>
      </div>

      <Field
        label={d.admin.producers.phone}
        hint={d.admin.producers.phoneHint}
        error={phone.trim() && !phoneOk ? phoneCheck.reason ?? null : null}
      >
        <input
          name="phone"
          required
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="0722 333 444"
          aria-invalid={Boolean(phone.trim()) && !phoneOk}
          className={inputClass}
        />
        {phoneOk && (
          <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            {formatPhoneForDisplay(phoneCheck.e164)}
            {isDemoNumber && (
              <span className="opacity-80"> — {d.admin.producers.demoNumber}</span>
            )}
          </p>
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={d.admin.producers.city}>
          <select
            name="cityId"
            required
            value={cityId ?? ""}
            onChange={(e) => setCityId(e.target.value ? Number(e.target.value) : null)}
            className={inputClass}
          >
            <option value="">{d.admin.producers.chooseCity}</option>
            {sortedCities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.countyName}
              </option>
            ))}
          </select>
        </Field>

        <Field label={d.admin.producers.county} hint={d.admin.producers.countyDerived}>
          <input
            value={county ?? "—"}
            readOnly
            tabIndex={-1}
            aria-readonly
            className={`${inputClass} cursor-not-allowed opacity-60`}
          />
        </Field>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-black/10 p-3 dark:border-white/15">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={initial.isActive}
          className="mt-0.5 h-4 w-4 accent-emerald-600"
        />
        <span>
          <span className="block text-sm font-medium">{d.admin.producers.active}</span>
          <span className="block text-xs opacity-60">{d.admin.producers.activeHint}</span>
        </span>
      </label>

      {state.error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {state.error}
        </p>
      )}
      {state.ok && initial.id != null && (
        <p className="rounded-lg bg-emerald-600/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
          {d.admin.producers.updated}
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
  error,
  children,
}: {
  label: string;
  hint?: string | null;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs opacity-60">{hint}</span>
      ) : null}
    </label>
  );
}
