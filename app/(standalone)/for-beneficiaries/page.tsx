import type { Metadata, Viewport } from "next";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { SvgDefs } from "@/app/_shared/primitives/SvgDefs";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { FAQ } from "./_lib/content";
import { BeneficiariesPage } from "./_components/sections";
import { BeneficiariesPageEffects } from "./_components/islands/BeneficiariesPageEffects";

/**
 * /for-beneficiaries, "For Beneficiaries": the dark landing for causes, from
 * the Claude Design export "Node Pages Beneficiaries", sharpened. See
 * docs/routes/for-beneficiaries.md.
 *
 * - **Standalone, with the site nav and footer.** The top bar is the site nav
 *   in its dark tone signed out and the page's own header signed in
 *   (`../_components/PersonaNav`); the site footer sits inside the page's
 *   `.dark` root, so it is dark for everyone. The same register as
 *   /for-hosts and /for-guests, outside the `(app)` shell.
 * - **Built at deploy** (`_lib/loaders.ts`, `cacheLife("deploy")`): the
 *   most-voted nominations with their real photo and artwork for the hero's
 *   orbit, real fans who voted in public, the platform's nomination and vote
 *   counts. Nothing reads the viewer or the request, so `next build` renders
 *   the whole page; frame first, each data piece in its own `<Suspense>`.
 * - **Honest about the pilot.** Causes on nomination pages and fan pledges are
 *   a pilot, not on dlogos.xyz yet; the page says so and tags every step Live,
 *   Pilot or Planned. The campaign panel and the scattered asks are examples
 *   and are labelled so (`_lib/content.ts`).
 * - **Islands:** the hero canvas, the scattered asks, the campaign panel and
 *   the page effects (PostHog, page view, dark <html>, Cal and email
 *   tracking, the smooth jump to the campaign).
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.forBeneficiaries);

export const viewport: Viewport = { themeColor: "#0e0b16", colorScheme: "dark" };

const breadcrumbs = buildBreadcrumbJsonLd({
  crumbs: [{ name: "Home", url: SITE_URL }, { name: "For beneficiaries" }],
});

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/for-beneficiaries#faq`,
  url: `${SITE_URL}/for-beneficiaries`,
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

export default function ForBeneficiariesPage() {
  return (
    <>
      <JsonLd graph={breadcrumbs} />
      <JsonLd graph={faqSchema} />
      <SvgDefs />
      <BrowsePageEffects />
      <BeneficiariesPageEffects />
      <BeneficiariesPage />
    </>
  );
}
