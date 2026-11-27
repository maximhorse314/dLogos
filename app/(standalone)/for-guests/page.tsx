import type { Metadata, Viewport } from "next";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { FAQ } from "./_lib/content";
import { GuestsPage } from "./_components/sections";
import { GuestsPageEffects } from "./_components/islands/GuestsPageEffects";

/**
 * /for-guests, "For guests": the dark landing for the people fans nominate,
 * from the Claude Design export "Node Pages Guests", cut down to what a guest
 * needs on the way to their own speaker page.
 *
 * - **Standalone.** Dark end to end, the same register as /for-hosts, so it
 *   lives outside the `(app)` shell (whose signed-out nav and footer are light
 *   paper). The top bar is the site nav in its dark tone signed out and the
 *   page's own header signed in (`../_components/PersonaNav`); the footer is
 *   the site footer, dark inside the page's `.dark` root.
 * - **Built at deploy** (`_lib/loaders.ts`, `cacheLife("deploy")`): the shows
 *   fans ask for most with their real artwork, one real speaker page (its
 *   board, totals, questions and voters), real nominee names for the search,
 *   real fan photos, the directory size. Nothing reads the viewer or the
 *   request, so `next build` renders the whole page; frame first, each data
 *   piece in its own `<Suspense>`.
 * - **Islands:** the hero canvas, the scattered asks, the live page, the
 *   pitch toggle, the speaker search (the `findSpeakers` Server Action: the
 *   people and their votes in one round trip) and the page effects (PostHog,
 *   page view, dark <html>, Cal tracking).
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.forGuests);

export const viewport: Viewport = { themeColor: "#0e0b16", colorScheme: "dark" };

const breadcrumbs = buildBreadcrumbJsonLd({
  crumbs: [{ name: "Home", url: SITE_URL }, { name: "For guests" }],
});

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/for-guests#faq`,
  url: `${SITE_URL}/for-guests`,
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

export default function ForGuestsPage() {
  return (
    <>
      <JsonLd graph={breadcrumbs} />
      <JsonLd graph={faqSchema} />
      <BrowsePageEffects />
      <GuestsPageEffects />
      <GuestsPage />
    </>
  );
}
