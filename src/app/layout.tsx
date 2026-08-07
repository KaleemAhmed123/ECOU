import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ecou",
  description:
    "One voice, echoed to every grower nearby — voice-first agricultural matching and SMS dispatch for Romania.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
