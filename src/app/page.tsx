import { getCatalog, toCatalogResponse } from "@/lib/catalog";
import { configuredBuyerRegion } from "@/lib/phone";
import { VoiceSearch } from "@/components/voice-search";

// The catalog is loaded here rather than fetched by the client. It is the same
// 145 rows the extraction prompt saw, it never changes between reseeds, and
// having it in the first render means the confirmation form's dropdowns are
// populated the instant the buyer gets there.
export const dynamic = "force-dynamic";

export default async function Home() {
  const catalog = toCatalogResponse(await getCatalog());

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-gradient-to-b from-emerald-50/60 to-transparent p-6 dark:from-emerald-950/20">
      <header className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight">Ecou</h1>
        <p className="mt-1 text-sm opacity-70">One voice, echoed to every grower nearby.</p>
      </header>

      <VoiceSearch catalog={catalog} buyerRegion={configuredBuyerRegion()} />

      <footer className="max-w-md text-center text-xs opacity-50">
        Speak your request and Ecou finds producers near you, then texts them your contact
        details. Nothing is sent until you have checked it.
      </footer>
    </main>
  );
}
