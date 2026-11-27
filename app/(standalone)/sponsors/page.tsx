import type { Metadata, Viewport } from "next";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { FAQ } from "./_lib/content";
import { SponsorsPage } from "./_components/sections";
import { SponsorsPageEffects } from "./_components/islands/SponsorsPageEffects";

/**
 * /sponsors, "For sponsors": the page dLogos sends to prospective sponsors,
 * from the Claude Design export "Logos Sponsors Node Pages" with TJ's review.
 * Sponsorship is the primary way dLogos makes money, so this page sells it:
 * the case against interruptive ads, where a sponsor's name goes on a live
 * nomination, the three tiers and their prices, what gets reported, an
 * estimator over live nominations, and a brief form.
 *
 * - **Standalone.** Dark end to end, the same register as /for-hosts and
 *   /for-guests, so it lives outside the `(app)` shell. The top bar is the
 *   site nav in its dark tone signed out and the page's own header signed in
 *   (`../_components/PersonaNav`); the footer is the site footer.
 * - **Built at deploy** (`_lib/loaders.ts`, `cacheLife("deploy")`): the
 *   most-voted nominations with their topics (the estimator), one of them
 *   with its fans (the placement mockups), and the platform totals. Nothing
 *   reads the viewer or the request; frame first, each data piece in its own
 *   `<Suspense>`. Prices and slots come from the tier registry
 *   (`lib/nomination/sponsorTiers.ts`), the same one the nomination page's
 *   sponsor sections read.
 * - **Islands:** the hero canvas, the placement viewer, the estimator (its
 *   code loads on the first click of a `[data-estimate]` link), the brief
 *   form (the `sendSponsorBrief` Server Action) and the page effects.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.sponsors);

export const viewport: Viewport = { themeColor: "#0e0b16", colorScheme: "dark" };

const breadcrumbs = buildBreadcrumbJsonLd({
  crumbs: [{ name: "Home", url: SITE_URL }, { name: "For sponsors" }],
});

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/sponsors#faq`,
  url: `${SITE_URL}/sponsors`,
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

export default function SponsorsRoute() {
  return (
    <>
      <JsonLd graph={breadcrumbs} />
      <JsonLd graph={faqSchema} />
      <BrowsePageEffects />
      <SponsorsPageEffects />
      <SponsorsPage />
    </>
  );
}
