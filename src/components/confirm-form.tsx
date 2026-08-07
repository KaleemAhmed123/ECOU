"use client";

// The last step before anything irreversible happens.
//
// Everything on this screen is prefilled from what the model heard and every
// field is editable, because the two are not in tension: the model is right most
// of the time, and the one time it is not, an SMS has already gone to a farmer.
// The SRS wanted dispatch to be automatic. This screen is the deliberate
// departure — see docs/DEVIATIONS.md #8.
//
// The phone number gets the most room and the clearest validation. It is the
// only field where being wrong fails silently: the message sends, the farmer
// calls, and nobody ever finds out why the deal did not happen.

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  CatalogResponse,
  DispatchResponse,
  MatchView,
  PreviewResponse,
  RequestView,
} from "@/lib/api-types";
import { isApiError } from "@/lib/api-types";
import { CANONICAL_UNITS } from "@/lib/units";
import { normalizePhone, formatPhoneForDisplay, type RegionCode } from "@/lib/phone";

type Props = {
  requestId: string;
  initial: RequestView;
  catalog: CatalogResponse;
  buyerRegion: Exclude<RegionCode, "INTL">;
  sessionId: string;
  onRestart: () => void;
  onSent: () => void;
  error: string | null;
};

export function ConfirmForm({ requestId, initial, catalog, buyerRegion, sessionId, onRestart, onSent, error }: Props) {
  const [productId, setProductId] = useState<number | null>(initial.productId);
  const [cityId, setCityId] = useState<number | null>(initial.cityId);
  const [countyId, setCountyId] = useState<number | null>(initial.countyId);
  const [quantity, setQuantity] = useState<string>(initial.quantity != null ? String(initial.quantity) : "");
  const [unit, setUnit] = useState<string>(initial.unit || "kg");
  const [variety, setVariety] = useState(initial.variety ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [buyerName, setBuyerName] = useState(initial.buyerName ?? "");
  const [phone, setPhone] = useState(initial.buyerPhone ?? "");

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [result, setResult] = useState<DispatchResponse | null>(null);

  const phoneCheck = useMemo(() => normalizePhone(phone, buyerRegion), [phone, buyerRegion]);
  const product = catalog.products.find((p) => p.id === productId) ?? null;

  const canPreview = productId != null && (cityId != null || countyId != null);

  // Debounced so changing the city does not fire a query per keystroke, and
  // guarded so a slow earlier response cannot overwrite a newer one — the buyer
  // clicking through three products would otherwise settle on whichever
  // request happened to land last.
  useEffect(() => {
    if (!canPreview) return;

    let stale = false;
    const handle = setTimeout(async () => {
      setPreviewing(true);
      try {
        const response = await fetch("/api/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ productId, cityId, countyId }),
        });
        const data = await response.json();
        if (!stale) setPreview(isApiError(data) ? null : (data as PreviewResponse));
      } catch {
        if (!stale) setPreview(null);
      } finally {
        if (!stale) setPreviewing(false);
      }
    }, 250);

    return () => {
      stale = true;
      clearTimeout(handle);
    };
  }, [productId, cityId, countyId, canPreview]);

  // Derived rather than stored: when the buyer clears the product, the old
  // match count must disappear immediately, not linger until a fetch resolves.
  const shownPreview = canPreview ? preview : null;

  const send = useCallback(async () => {
    setSending(true);
    setSendError(null);
    try {
      const response = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId,
          productId,
          cityId,
          countyId,
          quantity: quantity.trim() ? Number(quantity) : null,
          unit,
          variety: variety.trim() || null,
          notes: notes.trim() || null,
          buyerName: buyerName.trim() || null,
          buyerPhone: phone,
          sessionId,
        }),
      });
      const data = await response.json();
      if (!response.ok || isApiError(data)) {
        setSendError(isApiError(data) ? data.error : "The dispatch failed.");
        return;
      }
      setResult(data as DispatchResponse);
      onSent();
    } catch {
      setSendError("Could not reach the server. Nothing was sent.");
    } finally {
      setSending(false);
    }
  }, [buyerName, cityId, countyId, notes, phone, productId, quantity, requestId, sessionId, unit, variety, onSent]);

  if (result) {
    return <SentPanel result={result} onRestart={onRestart} />;
  }

  const canSend =
    productId != null && (cityId != null || countyId != null) && phoneCheck.valid && phoneCheck.isMobile && !sending;

  return (
    <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white/50 p-6 shadow-sm backdrop-blur dark:border-white/15 dark:bg-white/5">
      <header className="mb-5">
        <h2 className="text-lg font-medium">Check before sending</h2>
        {initial.transcript && (
          <p className="mt-2 rounded-lg bg-black/5 px-3 py-2 text-sm italic opacity-75 dark:bg-white/10">
            “{initial.transcript}”
          </p>
        )}
      </header>

      {error && <Notice tone="warn">{error}</Notice>}

      <div className="grid gap-4">
        <Field label="Produce" hint={initial.rawProductText && !product ? `I heard “${initial.rawProductText}”` : null}>
          <select
            value={productId ?? ""}
            onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : null)}
            className={inputClass}
          >
            <option value="">Choose produce…</option>
            {catalog.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.imported ? " (imported)" : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Where"
          hint={initial.rawLocationText && cityId == null && countyId == null ? `I heard “${initial.rawLocationText}”` : null}
        >
          <select
            value={cityId ?? ""}
            onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              setCityId(id);
              // A city always implies its county, and the server enforces the
              // same rule — this just keeps the preview honest while editing.
              const city = catalog.cities.find((c) => c.id === id);
              if (city) setCountyId(city.countyId);
            }}
            className={inputClass}
          >
            <option value="">Choose a city…</option>
            {catalog.cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.countyName}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Field label="How much" hint="Optional — the farmer sees it, it does not narrow the search">
            <input
              type="number"
              min="0"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="200"
              className={inputClass}
            />
          </Field>
          <Field label="Unit">
            <select value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass}>
              {CANONICAL_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Your name" hint="Optional">
            <input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} placeholder="Ion Popescu" className={inputClass} />
          </Field>
          <Field label="Variety" hint="Optional">
            <input value={variety} onChange={(e) => setVariety(e.target.value)} placeholder="Golden" className={inputClass} />
          </Field>
        </div>

        <Field
          label="Your phone number"
          hint={
            buyerRegion === "RO"
              ? "Farmers call this number directly — check every digit"
              : "Farmers call this number directly. Include the country code, e.g. +91 …"
          }
          error={phone.trim() && !(phoneCheck.valid && phoneCheck.isMobile) ? phoneCheck.reason ?? "That does not look like a mobile number" : null}
        >
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={buyerRegion === "RO" ? "0722 333 444" : "+91 63060 26859"}
            className={inputClass}
            aria-invalid={Boolean(phone.trim()) && !(phoneCheck.valid && phoneCheck.isMobile)}
          />
          {phoneCheck.valid && phoneCheck.isMobile && (
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
              Sends as {formatPhoneForDisplay(phoneCheck.e164)}
            </p>
          )}
        </Field>

        <Field label="Anything else" hint="Optional — kept short, it goes in the message">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="organic only, delivery this week" maxLength={120} className={inputClass} />
        </Field>
      </div>

      <div className="mt-5">
        <MatchSummary preview={shownPreview} loading={previewing} productName={product?.name ?? null} />
      </div>

      {sendError && <Notice tone="error">{sendError}</Notice>}

      <div className="mt-5 flex gap-3">
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-black/15 disabled:text-black/40 dark:disabled:bg-white/10 dark:disabled:text-white/40"
        >
          {sending
            ? "Sending…"
            : shownPreview?.count
              ? `Send to ${shownPreview.count} producer${shownPreview.count === 1 ? "" : "s"}`
              : "Send"}
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="rounded-xl border border-black/15 px-4 py-3 text-sm transition hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
        >
          Start over
        </button>
      </div>
    </section>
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

function Notice({ tone, children }: { tone: "warn" | "error" | "info"; children: React.ReactNode }) {
  const tones = {
    warn: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
    error: "bg-red-500/10 text-red-700 dark:text-red-300",
    info: "bg-black/5 dark:bg-white/10",
  };
  return <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${tones[tone]}`}>{children}</p>;
}

function MatchSummary({
  preview,
  loading,
  productName,
}: {
  preview: PreviewResponse | null;
  loading: boolean;
  productName: string | null;
}) {
  if (loading && !preview) {
    return <p className="text-sm opacity-60">Looking for producers…</p>;
  }
  if (!preview) {
    return <p className="text-sm opacity-60">Choose produce and a place to see who would be contacted.</p>;
  }
  if (preview.count === 0) {
    return (
      <Notice tone="warn">
        Nobody nearby lists {productName?.toLowerCase() ?? "that"} — not even in the neighbouring
        counties. Try another product or a different city.
      </Notice>
    );
  }

  return (
    <div className="rounded-xl border border-black/10 p-3 dark:border-white/15">
      <p className="text-sm font-medium">
        {preview.count} producer{preview.count === 1 ? "" : "s"} will be texted
        {preview.widened && <span className="font-normal opacity-70"> — from neighbouring counties</span>}
      </p>
      {preview.outOfSeason && (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
          This is outside the usual season here, so most of these will be distributors.
        </p>
      )}
      <MatchList matches={preview.matches} />
    </div>
  );
}

function MatchList({ matches }: { matches: MatchView[] }) {
  const shown = matches.slice(0, 6);
  return (
    <>
      <ul className="mt-2 divide-y divide-black/5 text-sm dark:divide-white/10">
        {shown.map((m, i) => (
          <li key={`${m.name}-${i}`} className="flex items-baseline justify-between gap-3 py-1.5">
            <span className="truncate">
              {m.name}
              <span className="opacity-60"> · {m.cityName}</span>
            </span>
            <span className="shrink-0 tabular-nums opacity-80">{m.pricePerKg.toFixed(2)} lei/kg</span>
          </li>
        ))}
      </ul>
      {matches.length > shown.length && (
        <p className="mt-2 text-xs opacity-60">and {matches.length - shown.length} more</p>
      )}
      {/* Phone numbers are never in this payload — the buyer gets names and
          prices, the farmer gets the buyer's number. */}
    </>
  );
}

function SentPanel({ result, onRestart }: { result: DispatchResponse; onRestart: () => void }) {
  const nobody = result.matched === 0;

  return (
    <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white/50 p-6 text-center shadow-sm backdrop-blur dark:border-white/15 dark:bg-white/5">
      <div
        className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
          nobody ? "bg-amber-500/15 text-amber-600" : "bg-emerald-600/15 text-emerald-600"
        }`}
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {nobody ? <path d="M12 8v5M12 17h.01" /> : <path d="m4 12 6 6L20 6" />}
        </svg>
      </div>

      <h2 className="mt-4 text-lg font-medium">
        {nobody ? "No producers matched" : `Sent to ${result.sent} producer${result.sent === 1 ? "" : "s"}`}
      </h2>

      <p className="mt-1 text-sm opacity-70">
        {nobody
          ? result.message ?? "Nothing was sent."
          : "They have your number and will call or WhatsApp you directly."}
      </p>

      {result.failed ? (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
          {result.failed} message{result.failed === 1 ? "" : "s"} could not be delivered.
        </p>
      ) : null}

      {result.smsPreview && (
        <div className="mt-4 text-left">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide opacity-50">What they received</p>
          <p className="rounded-lg bg-black/5 px-3 py-2 text-sm dark:bg-white/10">{result.smsPreview}</p>
        </div>
      )}

      {result.matches.length > 0 && (
        <div className="mt-4 text-left">
          <MatchList matches={result.matches} />
        </div>
      )}

      <button
        type="button"
        onClick={onRestart}
        className="mt-6 w-full rounded-xl bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-700"
      >
        New request
      </button>
    </section>
  );
}
