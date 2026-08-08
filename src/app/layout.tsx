import type { Metadata } from "next";
import "./globals.css";
import { I18nProvider } from "@/components/i18n-provider";
import { SiteHeader } from "@/components/site-header";
import { getTranslations } from "@/lib/i18n/server";
import { LOCALE_TAGS } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Ecou",
  description:
    "One voice, echoed to every grower nearby — voice-first agricultural matching and SMS dispatch for Romania.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // `lang` has to be right for more than validation: it is what a screen reader
  // switches pronunciation on, and what the browser offers to translate from.
  const { locale } = await getTranslations();

  return (
    <html lang={LOCALE_TAGS[locale]}>
      <body className="antialiased">
        <I18nProvider locale={locale}>
          <SiteHeader />
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
