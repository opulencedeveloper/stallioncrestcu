import Box from "@mui/material/Box";
import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { headers } from "next/headers";
import SiteNotice from "@/components/layout/SiteNotice";
import ClientProvider from "@/components/shared/ClientProvider";
import SkipLink from "@/components/shared/SkipLink";
import ThemeRegistry from "@/components/shared/ThemeRegistry";
import { describePage, siteContent } from "@/resources/layout";
import { sideNavWidthVar } from "@/theme/tokens";
import { BRAND } from "@/constants/brand";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], display: "swap" });

// Safeguards: the footer line's sentence starts every description, and no
// page is indexed (SAFE-002, SAFE-005).
export const metadata: Metadata = {
  title: {
    default: siteContent.fullName,
    template: `%s · ${siteContent.name}`,
  },
  description: describePage(`Online banking for ${BRAND.NAME} members.`),
  applicationName: siteContent.name,
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  formatDetection: { email: false, address: false, telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  colorScheme: "light",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The per-request CSP nonce set by src/proxy.ts, for Emotion's <style>
  // tags. Reading headers makes every page render per request, which a
  // nonce needs anyway (D24).
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="en" className={geistSans.variable}>
      <body>
        <ThemeRegistry nonce={nonce}>
          <ClientProvider>
            <SkipLink />
            <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100dvh", pl: `var(${sideNavWidthVar})`, "@media print": { minHeight: 0 } }}>
              {/* The page fills the window, so the footer line sits at the
                  bottom of a short page too. The public footer, with "Sign in"
                  and "Open an account", is only on the pages of signed-out
                  visitors (their layouts render it; owner, Phase 5A review). */}
              <Box sx={{ flex: "1 0 auto", display: "flex", flexDirection: "column" }}>
                {children}
              </Box>
              <SiteNotice />
            </Box>
          </ClientProvider>
        </ThemeRegistry>
      </body>
    </html>
  );
}
