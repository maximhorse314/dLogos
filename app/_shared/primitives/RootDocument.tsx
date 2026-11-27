import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SITE_URL, assertProdSiteUrl } from "@/lib/seo";
import { fontVariables } from "@/lib/fonts";
// Meta pixel off by decision 2026-10-14 (long tasks on `/`); re-enable by uncommenting.
// import { MetaPixel } from "@/app/_shared/analytics/MetaPixel";
import { AttributionCapture } from "@/app/_shared/analytics/AttributionCapture";
import { AUTH_HINT_SCRIPT } from "@/utils/authHint";
import { KEPT_VIEWER_SCRIPT } from "@/app/_shared/islands/viewer/keptViewer";
import { NavigationProgress } from "@/app/_shared/islands/NavigationProgress";
import { ImageFallbacks } from "@/app/_shared/islands/ImageFallbacks";

import "@/styles/app.css";
import "@/lib/fonts/author-fallback.css";

assertProdSiteUrl();

/**
 * THE DOCUMENT: `<html>`, `<head>` and `<body>` for the root layout (`app/layout.tsx`) and the
 * site 404 (`app/global-not-found.tsx`, which bypasses the root layout). Every custom face comes
 * from `lib/fonts`; the global stylesheet is imported here because neither `_app` nor `_document`
 * reaches the app tree.
 *
 * Free of dynamic APIs (`headers()`, `cookies()`): one call here makes every route dynamic
 * (docs/playbooks/caching.md §3).
 */

export const ROOT_METADATA: Metadata = {
  // A relative og/twitter image (a seeded `/podcasts/...` artwork) resolves against the canonical site.
  metadataBase: new URL(SITE_URL),
  applicationName: "dLogos",
  icons: { icon: [{ url: "/favicon.png", sizes: "any" }] },
  formatDetection: { telephone: false },
  // Indexable by default; a page that must stay out (404s, flows, hidden pairs) sets its own robots.
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: {
    siteName: "dLogos",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    site: "@dLogosxyz",
    card: "summary_large_image",
  },
  other: {
    "facebook-domain-verification": "z0h4zc8d9at0wq4r71w7sbs9ta303y",
  },
};

export const ROOT_VIEWPORT: Viewport = {
  themeColor: "#8B5CF6",
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  viewportFit: "cover",
};

export function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Signed-in or signed-out chrome before first paint, from the layout hint (utils/authHint.ts);
            then whether the browser tier's kept viewer will draw the slots (keptViewer.ts). */}
        <script dangerouslySetInnerHTML={{ __html: AUTH_HINT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: KEPT_VIEWER_SCRIPT }} />
      </head>
      {/* `overflow-x-clip`, not `hidden`: with <html> also clipping, `hidden` turns <body> into a
          scroll container and every `position: sticky` element pins to it (page.md §14). */}
      <body className="overflow-x-clip">
        {/* Once for every page, the shell's and the standalone flows' alike. */}
        <NavigationProgress />
        <ImageFallbacks />
        {children}
        <Analytics />
        <SpeedInsights />
        {/* Meta pixel off by decision 2026-10-14 (long tasks on `/`); re-enable by uncommenting. */}
        {/* <MetaPixel /> */}
        <AttributionCapture />
      </body>
    </html>
  );
}
