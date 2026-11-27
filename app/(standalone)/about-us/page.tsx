import type { Metadata, Viewport } from "next";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { SvgDefs } from "@/app/_shared/primitives/SvgDefs";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { HERO, TEAM } from "./_lib/content";
import { AboutPage } from "./_components/sections";
import { AboutEffects } from "./_components/islands/AboutEffects";

/**
 * /about-us: who dLogos is, in the /vision register. A dialogue in eight
 * sections, one per letter of διάλογος. See docs/routes/about-us.md.
 *
 * - **Standalone, with the site nav and footer.** As on /for-hosts and
 *   /for-guests: the top bar is the site nav in its dark tone signed out and
 *   the page's own header signed in (`../_components/PersonaNav`); the site
 *   footer sits inside the page's `.dark` root. No data read depends on the
 *   viewer (only the top bar does).
 * - **Built at deploy** (`_lib/loaders.ts`, `cacheLife("deploy")`): the
 *   platform totals and up to nine live nominations, most votes first, each
 *   quoting a fan (three on screen, rotating). Nothing reads the viewer or
 *   the request, so `next build` renders the whole page; frame first, each
 *   data piece in its own `<Suspense>`.
 * - **Islands:** the hero's word field and the page effects (PostHog, the
 *   spine, the name story, reveals). `BrowsePageEffects` tracks the links
 *   and swaps a broken photo for its initials.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.aboutUs);

export const viewport: Viewport = { themeColor: "#0e0b16", colorScheme: "dark" };

const breadcrumbs = buildBreadcrumbJsonLd({
  crumbs: [{ name: "Home", url: SITE_URL }, { name: "About" }],
});

const aboutSchema = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  "@id": `${SITE_URL}/about-us#about`,
  url: `${SITE_URL}/about-us`,
  name: PAGE_SEO.aboutUs.title,
  description: PAGE_SEO.aboutUs.description,
  mainEntity: {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: "dLogos",
    legalName: "dLogos, PBC",
    url: SITE_URL,
    logo: `${SITE_URL}/logo_meta.jpg`,
    slogan: HERO.title,
    founder: TEAM.founders.map((founder) => ({
      "@type": "Person",
      name: founder.name,
      jobTitle: founder.role,
      image: `${SITE_URL}${founder.photo}`,
    })),
  },
};

export default function AboutUsPage() {
  return (
    <>
      <JsonLd graph={breadcrumbs} />
      <JsonLd graph={aboutSchema} />
      <SvgDefs />
      <BrowsePageEffects />
      <AboutEffects />
      <AboutPage />
    </>
  );
}
