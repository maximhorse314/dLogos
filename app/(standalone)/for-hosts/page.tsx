import type { Metadata, Viewport } from "next";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { SvgDefs } from "@/app/_shared/primitives/SvgDefs";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { FAQ } from "./_lib/content";
import { ShowsPage } from "./_components/sections";
import { ShowsPageEffects } from "./_components/islands/ShowsPageEffects";

/**
 * /for-hosts, "For Shows & Hosts": the dark landing for hosts, from the
 * Claude Design export "Node Pages dLogos Shows". See
 * docs/routes/for-hosts.md. (It was /for-hosts until 2026-10-20; that
 * address redirects here, next.config.js.)
 *
 * - **Standalone, with the site nav and footer.** The top bar is the site nav
 *   in its dark tone signed out and the page's own header signed in
 *   (`../_components/PersonaNav`); the site footer sits inside the page's
 *   `.dark` root, so it is dark for everyone. The page lives outside the
 *   `(app)` shell, whose signed-out nav and footer are light paper.
 * - **Built at deploy** (`_lib/loaders.ts`, `cacheLife("deploy")`): the
 *   most-voted nominations with real fans who voted for them, real nominee
 *   and fan photos for the two canvases, real fan questions, the directory
 *   size. Nothing reads the viewer or the request, so `next build` renders
 *   the whole page; frame first, each data piece in its own `<Suspense>`.
 * - **Islands:** the hero and closing canvases, the show search (a Server
 *   Action per query: the shows and their fan activity; the shared claim
 *   dialog loads on a claim), and the page effects (PostHog, page view, dark
 *   <html> for the dialog, Cal tracking).
 */


export const metadata: Metadata = pageMetadata(PAGE_SEO.podcasters, {
  description:
    "Grow your show before you record. Fans nominate guests, rank questions and share your show between episodes. Find your show's page on dLogos and claim it.",
});

export const viewport: Viewport = { themeColor: "#0e0b16", colorScheme: "dark" };

const breadcrumbs = buildBreadcrumbJsonLd({
  crumbs: [{ name: "Home", url: SITE_URL }, { name: "For hosts" }],
});

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/for-hosts#faq`,
  url: `${SITE_URL}/for-hosts`,
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

export default function PodcastersPage() {
  return (
    <>
      <JsonLd graph={breadcrumbs} />
      <JsonLd graph={faqSchema} />
      <SvgDefs />
      <BrowsePageEffects />
      <ShowsPageEffects />
      <ShowsPage />
    </>
  );
}
