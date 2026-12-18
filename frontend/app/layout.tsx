import type { Metadata } from "next";
import { connection } from "next/server";
import { Geist_Mono, Play } from "next/font/google";
import "./globals.css";

// Play has these two weights only: font-medium shows as 400, font-semibold as 700
const play = Play({
  variable: "--font-play",
  weight: ["400", "700"],
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

import DeviceRestriction from "@/components/DeviceRestriction";
import GlobalSecurity from "@/components/GlobalSecurity";
import BackendBusy from "@/components/BackendBusy";
import ServerGate from "@/components/ServerGate";
import NavigationProgress from "@/components/NavigationProgress";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";
import { Suspense } from "react";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME}: ${SITE_TAGLINE}`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: { type: "website", siteName: SITE_NAME, title: `${SITE_NAME}: ${SITE_TAGLINE}`, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Render per request: each response's scripts need that request's CSP nonce (middleware.ts),
  // which a page prerendered at build time wouldn't have
  await connection();

  return (
    <html lang="en" className="dark" suppressHydrationWarning={true}>
      <body
        className={`${play.variable} ${geistMono.variable} antialiased`}
      >
        <GlobalSecurity />
        <BackendBusy />
        <ServerGate />
        <Suspense>
          <NavigationProgress />
        </Suspense>
        <DeviceRestriction>
          {children}
        </DeviceRestriction>
      </body>
    </html>
  );
}
