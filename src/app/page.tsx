import Link from "next/link";
import { getCatalog, toCatalogResponse } from "@/lib/catalog";
import { configuredBuyerRegion } from "@/lib/phone";
import { createChallenge, isChallengeEnabled } from "@/lib/challenge";
import { getTranslations } from "@/lib/i18n/server";
import { VoiceSearch } from "@/components/voice-search";

// The catalog is loaded here rather than fetched by the client. It is the same
// rows the extraction prompt saw, it never changes between reseeds, and having
// it in the first render means the confirmation form's dropdowns are populated
// the instant the buyer gets there.
export const dynamic = "force-dynamic";

type Search = { product?: string; county?: string; city?: string };

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const params = await searchParams;
  const { locale, d } = await getTranslations();
  const catalog = toCatalogResponse(await getCatalog());

  // Minted here so the spam challenge is on screen in the first paint of the
  // review screen rather than arriving after it. The page is force-dynamic, so
  // every load gets its own; the token carries its own expiry and is checked
  // server-side at dispatch.
  //
  // Null while ENABLE_CAPTCHA is off, which is what makes the review screen
  // render without a sum. The dispatch route makes the same check itself.
  const challenge = isChallengeEnabled() ? createChallenge(locale) : null;

  // Arriving from the catalogue with something already chosen. Validated here
  // rather than trusted: a hand-edited URL should skip the preselect, not
  // render a form referring to a product that does not exist.
  const asId = (value: string | undefined) =>
    value && Number.isFinite(Number(value)) ? Number(value) : null;

  const productId = asId(params.product);
  const cityId = asId(params.city);
  const countyId = asId(params.county);

  const preselect =
    productId != null && catalog.products.some((p) => p.id === productId)
      ? {
          productId,
          cityId: cityId != null && catalog.cities.some((c) => c.id === cityId) ? cityId : null,
          countyId:
            countyId != null && catalog.counties.some((c) => c.id === countyId) ? countyId : null,
        }
      : null;

  return (
    <main className="flex min-h-[calc(100vh-3.25rem)] flex-col items-center justify-center gap-8 bg-gradient-to-b from-emerald-50/60 to-transparent p-6 dark:from-emerald-950/20">
      <header className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight">{d.common.appName}</h1>
        <p className="mt-1 text-sm opacity-70">{d.common.tagline}</p>
      </header>

      <VoiceSearch
        catalog={catalog}
        buyerRegion={configuredBuyerRegion()}
        preselect={preselect}
        challenge={challenge}
      />

      <footer className="max-w-md text-center text-xs opacity-50">
        {d.home.footer}
      </footer>

      {/* SRS section 3 step 1 offers two doors. This is the sign for the other
          one — without it, the catalogue is a page only we know about. */}
      <Link
        href="/directory"
        className="rounded-full border border-black/10 px-4 py-2 text-sm transition hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
      >
        {d.home.orBrowse} →
      </Link>
    </main>
  );
}
