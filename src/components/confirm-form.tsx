"use client";

// The last steps before anything irreversible happens.
//
// Two screens, not one:
//
//   details → check and correct what was heard, and give a phone number
//   review  → see exactly who is about to be texted, then pass the sum and send
//
// They were one screen and it was too much at once: the buyer scrolled past a
// list of strangers to reach a maths question sitting above the send button, and
// the list — the whole point of the check — read as a footnote. Splitting them
// puts one question on each screen. The second screen is also the honest place
// for the recipients, because that is the screen with the irreversible button.
//
// Everything on the details screen is prefilled from what the model heard and
// every field is editable, because the two are not in tension: the model is
// right most of the time, and the one time it is not, an SMS has already gone
// to a farmer. The SRS wanted dispatch to be automatic. This is the deliberate
// departure.
//
// The phone number gets the most room and the clearest validation. It is the
// only field where being wrong fails silently: the message sends, the farmer
// calls, and nobody ever finds out why the deal did not happen.
//
// This is also where the buyer arrives from the directory, with a product and a
// city already chosen and nothing spoken at all — so nothing here may assume a
// transcript exists.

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
import { productName } from "@/lib/product-label";
import { fmt, plural } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import { Challenge, type ChallengeView } from "./challenge";

type Props = {
  requestId: string;
  initial: RequestView;
  catalog: CatalogResponse;
  buyerRegion: Exclude<RegionCode, "INTL">;
  sessionId: string;
  challenge: ChallengeView | null;
  onRestart: () => void;
  onSent: () => void;
  error: string | null;
};

export function ConfirmForm({ requestId, initial, catalog, buyerRegion, sessionId, challenge: initialChallenge, onRestart, onSent, error }: Props) {
  const { d, locale } = useI18n();

  const [productId, setProductId] = useState<number | null>(initial.productId);
  const [cityId, setCityId] = useState<number | null>(initial.cityId);
  const [countyId, setCountyId] = useState<number | null>(initial.countyId);
  const [quantity, setQuantity] = useState<string>(initial.quantity != null ? String(initial.quantity) : "");
  const [unit, setUnit] = useState<string>(initial.unit || "kg");
  const [variety, setVariety] = useState(initial.variety ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [buyerName, setBuyerName] = useState(initial.buyerName ?? "");
  const [phone, setPhone] = useState(initial.buyerPhone ?? "");

  const [step, setStep] = useState<"details" | "review">("details");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [result, setResult] = useState<DispatchResponse | null>(null);
  const [challenge, setChallenge] = useState<{ token: string; answer: string } | null>(null);

  const phoneCheck = useMemo(() => normalizePhone(phone, buyerRegion), [phone, buyerRegion]);
  const product = catalog.products.find((p) => p.id === productId) ?? null;
  const productLabel = product ? productName(product, locale) : null;

  // Sorting by the displayed name rather than by id, with Romanian collation
  // when the labels are Romanian — otherwise "Ardei" sorts after "Zmeură"
  // because the underlying list is ordered by the English name.
  const products = useMemo(() => {
    const collator = new Intl.Collator(locale === "ro" ? "ro" : "en");
    return [...catalog.products].sort((a, b) =>
      collator.compare(productName(a, locale), productName(b, locale)),
    );
  }, [catalog.products, locale]);

  const cities = useMemo(() => {
    const collator = new Intl.Collator("ro");
    return [...catalog.cities].sort((a, b) => collator.compare(a.name, b.name));
  }, [catalog.cities]);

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
          challengeToken: challenge?.token ?? null,
          challengeAnswer: challenge?.answer ?? null,
        }),
      });
      const data = await response.json();
      if (!response.ok || isApiError(data)) {
        setSendError(isApiError(data) ? data.error : d.confirm.dispatchFailed);
        return;
      }
      setResult(data as DispatchResponse);
      onSent();
    } catch {
      setSendError(d.confirm.unreachable);
    } finally {
      setSending(false);
    }
  }, [buyerName, challenge, cityId, countyId, d.confirm.dispatchFailed, d.confirm.unreachable, notes, phone, productId, quantity, requestId, sessionId, unit, variety, onSent]);

  if (result) {
    return <SentPanel result={result} onRestart={onRestart} />;
  }

  const phoneOk = phoneCheck.valid && phoneCheck.isMobile;
  // Everything the dispatch needs, minus the sum. Gating "Review" on this means
  // the second screen is never reached in a state that cannot send from it.
  const canContinue = productId != null && (cityId != null || countyId != null) && phoneOk;
  // No challenge was minted, so none can be solved — requiring one anyway would
  // leave the send button dead with nothing on screen explaining why.
  const solvedIfRequired = initialChallenge === null || challenge !== null;
  const canSend = canContinue && solvedIfRequired && !sending;

  const sendLabel = sending
    ? d.confirm.sending
    : shownPreview?.count
      ? plural(locale, shownPreview.count, d.confirm.sendToCount, d.confirm.sendToCountPlural)
      : d.confirm.send;

  if (step === "review") {
    return (
      <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white/50 p-6 shadow-sm backdrop-blur dark:border-white/15 dark:bg-white/5">
        <button
          type="button"
          onClick={() => setStep("details")}
          className="inline-flex items-center gap-1.5 text-sm opacity-60 transition hover:opacity-100"
        >
          <span aria-hidden>←</span>
          {d.confirm.backToDetails}
        </button>

        <header className="mb-5 mt-3">
          <h2 className="text-lg font-medium">{d.confirm.reviewTitle}</h2>
          <p className="mt-1 text-sm opacity-70">
            {[
              quantity.trim() ? `${quantity.trim()} ${unit}` : null,
              productLabel?.toLowerCase(),
              cityId != null
                ? catalog.cities.find((c) => c.id === cityId)?.name
                : catalog.counties.find((c) => c.id === countyId)?.name,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {phoneOk && (
            <p className="mt-0.5 text-sm opacity-70">
              {fmt(d.confirm.sendsAs, { number: formatPhoneForDisplay(phoneCheck.e164) }, locale)}
            </p>
          )}
        </header>

        <Recipients preview={shownPreview} loading={previewing} productLabel={productLabel} />

        {initialChallenge && (
          <div className="mt-5">
            <Challenge initial={initialChallenge} onSolved={setChallenge} />
          </div>
        )}

        {sendError && <Notice tone="error">{sendError}</Notice>}

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-black/15 disabled:text-black/40 dark:disabled:bg-white/10 dark:disabled:text-white/40"
          >
            {sendLabel}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="rounded-xl border border-black/15 px-4 py-3 text-sm transition hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
          >
            {d.confirm.startOver}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full max-w-xl rounded-2xl border border-black/10 bg-white/50 p-6 shadow-sm backdrop-blur dark:border-white/15 dark:bg-white/5">
      <header className="mb-5">
        <h2 className="text-lg font-medium">{d.confirm.title}</h2>
        {initial.transcript && (
          <p
            lang={initial.language}
            className="mt-2 rounded-lg bg-black/5 px-3 py-2 text-sm italic opacity-75 dark:bg-white/10"
          >
            “{initial.transcript}”
          </p>
        )}
      </header>

      {error && <Notice tone="warn">{error}</Notice>}

      <div className="grid gap-4">
        <Field
          label={d.confirm.produce}
          hint={
            initial.rawProductText && !product
              ? fmt(d.confirm.heard, { text: initial.rawProductText }, locale)
              : null
          }
        >
          <select
            value={productId ?? ""}
            onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : null)}
            className={inputClass}
          >
            <option value="">{d.confirm.chooseProduce}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {productName(p, locale)}
                {p.imported ? ` (${d.directory.imported.toLowerCase()})` : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={d.confirm.where}
          hint={
            initial.rawLocationText && cityId == null && countyId == null
              ? fmt(d.confirm.heard, { text: initial.rawLocationText }, locale)
              : null
          }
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
            <option value="">{d.confirm.chooseCity}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.countyName}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Field label={d.confirm.howMuch} hint={d.confirm.howMuchHint}>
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
          <Field label={d.confirm.unit}>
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
          <Field label={d.confirm.yourName} hint={d.common.optional}>
            <input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} placeholder="Ion Popescu" className={inputClass} />
          </Field>
          <Field label={d.confirm.variety} hint={d.common.optional}>
            <input value={variety} onChange={(e) => setVariety(e.target.value)} placeholder="Golden" className={inputClass} />
          </Field>
        </div>

        <Field
          label={d.confirm.phone}
          hint={buyerRegion === "RO" ? d.confirm.phoneHintLocal : d.confirm.phoneHintIntl}
          error={phone.trim() && !phoneOk ? phoneCheck.reason ?? d.confirm.phoneInvalid : null}
        >
          <input
            type="tel"
            inputMode="tel"
            // The one field the voice flow deliberately never fills. Focusing it
            // on arrival puts the cursor — and on a phone, the keyboard — where
            // the buyer has to act, instead of leaving them to find the one
            // empty box on a form that is otherwise already answered.
            autoFocus={!initial.buyerPhone}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={buyerRegion === "RO" ? "0722 333 444" : "+91 63060 26859"}
            className={inputClass}
            aria-invalid={Boolean(phone.trim()) && !phoneOk}
          />
          {phoneOk && (
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
              {fmt(d.confirm.sendsAs, { number: formatPhoneForDisplay(phoneCheck.e164) }, locale)}
            </p>
          )}
        </Field>

        <Field label={d.confirm.anythingElse} hint={d.confirm.anythingElseHint}>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={d.confirm.notesPlaceholder} maxLength={120} className={inputClass} />
        </Field>
      </div>

      {/* A count, not the list. The names belong on the review screen, next to
          the button that actually texts them. */}
      <div className="mt-5">
        <MatchCount preview={shownPreview} loading={previewing} productLabel={productLabel} />
      </div>

      <div className="mt-5 flex gap-3">
        <button
          type="button"
          onClick={() => setStep("review")}
          disabled={!canContinue}
          className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-black/15 disabled:text-black/40 dark:disabled:bg-white/10 dark:disabled:text-white/40"
        >
          {d.confirm.review}
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="rounded-xl border border-black/15 px-4 py-3 text-sm transition hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
        >
          {d.confirm.startOver}
        </button>
      </div>

      {/* Said only when it is the reason the button is dead, so it reads as an
          instruction rather than a standing complaint. */}
      {!canContinue && (
        <p className="mt-2 text-xs opacity-55">
          {productId == null || (cityId == null && countyId == null)
            ? d.confirm.needProductAndPlace
            : d.confirm.needPhone}
        </p>
      )}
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

/** One line on the details screen: how many, and whether that is a problem. */
function MatchCount({
  preview,
  loading,
  productLabel,
}: {
  preview: PreviewResponse | null;
  loading: boolean;
  productLabel: string | null;
}) {
  const { d, locale } = useI18n();

  if (loading && !preview) {
    return <p className="text-sm opacity-60">{d.confirm.lookingForProducers}</p>;
  }
  if (!preview) {
    return <p className="text-sm opacity-60">{d.confirm.chooseToSee}</p>;
  }
  if (preview.count === 0) {
    return (
      <Notice tone="warn">
        {productLabel
          ? fmt(d.confirm.nobodyNearby, { product: productLabel.toLowerCase() }, locale)
          : d.confirm.nobodyNearbyGeneric}
      </Notice>
    );
  }

  return (
    <p className="text-sm">
      <span className="font-medium">
        {plural(locale, preview.count, d.confirm.willBeTexted, d.confirm.willBeTextedPlural)}
      </span>
      {preview.widened && (
        <span className="opacity-70">{d.confirm.fromNeighbouring}</span>
      )}
      <span className="mt-0.5 block text-xs opacity-55">{d.confirm.seeThemNext}</span>
    </p>
  );
}

/** The review screen's list: everyone, named, each one openable. */
function Recipients({
  preview,
  loading,
  productLabel,
}: {
  preview: PreviewResponse | null;
  loading: boolean;
  productLabel: string | null;
}) {
  const { d, locale } = useI18n();

  if (loading && !preview) {
    return <p className="text-sm opacity-60">{d.confirm.lookingForProducers}</p>;
  }
  if (!preview || preview.count === 0) {
    return (
      <Notice tone="warn">
        {productLabel
          ? fmt(d.confirm.nobodyNearby, { product: productLabel.toLowerCase() }, locale)
          : d.confirm.nobodyNearbyGeneric}
      </Notice>
    );
  }

  return (
    <div>
      <p className="text-sm font-medium">
        {plural(locale, preview.count, d.confirm.willBeTexted, d.confirm.willBeTextedPlural)}
        {preview.widened && (
          <span className="font-normal opacity-70">{d.confirm.fromNeighbouring}</span>
        )}
      </p>
      {preview.outOfSeason && (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
          {d.confirm.outOfSeasonNote}
        </p>
      )}

      <MatchList matches={preview.matches} linked />
      <p className="mt-2 text-xs opacity-55">{d.confirm.tapForDetails}</p>
    </div>
  );
}

/**
 * Every match, in full. Not truncated: this is the screen where the buyer is
 * told exactly who receives their phone number, and "and 9 more" is not that.
 *
 * These open in a new tab, and that is load-bearing rather than a preference.
 * Everything the buyer has typed — the phone number most of all — lives in this
 * component's state, so navigating away and coming back loses the lot. The
 * review screen exists to be read *before* sending; a link on it that empties
 * the form is worse than no link. A new tab means the form is never left at all.
 *
 * `linked` is off on the sent screen: the request is over by then and there is
 * nothing left to protect.
 */
function MatchList({ matches, linked = false }: { matches: MatchView[]; linked?: boolean }) {
  const { d } = useI18n();

  return (
    <ul className="mt-2 divide-y divide-black/5 overflow-hidden rounded-xl border border-black/10 text-sm dark:divide-white/10 dark:border-white/15">
      {matches.map((m) => {
        const body = (
          <>
            <span className="min-w-0 truncate">
              <span className={linked ? "underline decoration-black/20 underline-offset-2 dark:decoration-white/25" : ""}>
                {m.name}
              </span>
              <span className="opacity-60"> · {m.cityName}</span>
            </span>
            <span className="flex shrink-0 items-baseline gap-1.5 tabular-nums opacity-80">
              {m.pricePerKg.toFixed(2)} {d.common.perKg}
              {linked && <ExternalIcon />}
            </span>
          </>
        );

        return (
          <li key={m.producerId}>
            {linked ? (
              <a
                href={`/directory/producers/${m.producerId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-baseline justify-between gap-3 px-3 py-2 transition hover:bg-black/[0.03] dark:hover:bg-white/5"
              >
                {body}
              </a>
            ) : (
              <span className="flex items-baseline justify-between gap-3 px-3 py-2">{body}</span>
            )}
          </li>
        );
      })}
      {/* Phone numbers are never in this payload — the buyer gets names and
          prices, the farmer gets the buyer's number. */}
    </ul>
  );
}

/** Says "this leaves the page" before the tap, not after. */
function ExternalIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 opacity-50"
      aria-hidden
    >
      <path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

function SentPanel({ result, onRestart }: { result: DispatchResponse; onRestart: () => void }) {
  const { d, locale } = useI18n();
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
        {nobody
          ? d.confirm.noMatchTitle
          : plural(locale, result.sent, d.confirm.sentTitle, d.confirm.sentTitlePlural)}
      </h2>

      <p className="mt-1 text-sm opacity-70">
        {nobody ? result.message ?? d.confirm.nothingSent : d.confirm.sentBody}
      </p>

      {result.failed ? (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
          {plural(locale, result.failed, d.confirm.notDelivered, d.confirm.notDeliveredPlural)}
        </p>
      ) : null}

      {result.smsPreview && (
        <div className="mt-4 text-left">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide opacity-50">
            {d.confirm.whatTheyReceived}
          </p>
          <p className="rounded-lg bg-black/5 px-3 py-2 text-sm dark:bg-white/10">
            {result.smsPreview}
          </p>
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
        {d.confirm.newRequest}
      </button>
    </section>
  );
}
