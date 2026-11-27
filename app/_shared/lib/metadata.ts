import type { Metadata } from "next";
import type { SEOHeadProps } from "@/lib/seo/headProps";
import { SITE_URL } from "@/lib/seo";

/** `SEOHead`'s defaults for the dLogos brand, so the App Router page emits the
 *  same tags the Pages route's `<SEOHead {...PAGE_SEO.x} />` does. */
const DEFAULT_DESCRIPTION = "Vote for guests and help shape the conversations your favorite podcasts record next.";
const DEFAULT_KEYWORDS =
  "audience-driven podcasting, podcast guest voting, podcast guest nominations, podcast speakers, listener demand, dLogos";
const DEFAULT_IMAGE = `${SITE_URL}/logo_meta.jpg`;

/** The site-wide Open Graph fields `_document` emitted on every Pages route. A
 *  page's own `openGraph` replaces the root layout's whole object, so every
 *  builder spreads these in. */
export const SITE_OPEN_GRAPH = { siteName: "dLogos", locale: "en_US" } as const;

/** `SEOHead`'s `robots` string ("index,follow", "noindex, nofollow") as Metadata. */
export function robotsFrom(value = "index,follow"): Metadata["robots"] {
  const v = value.toLowerCase();
  const index = !v.includes("noindex");
  // An indexable page lets search show its large share image (a site-wide header until 2026-10-14).
  return { index, follow: !v.includes("nofollow"), ...(index ? { "max-image-preview": "large" as const } : {}) };
}

/**
 * The site 404's head, exported by EVERY `not-found.tsx`. Next takes the 404's metadata from the
 * deepest `not-found` module, so one without this export blanks the title and drops `noindex`
 * (a browser's `notFound()` answers 200, so the tag is the only thing keeping it out of the index).
 */
export const NOT_FOUND_METADATA: Metadata = {
  title: "Page not found | dLogos",
  robots: { index: false, follow: false },
};

/**
 * A `PAGE_SEO` entry (the Pages routes' `SEOHead` props) as App Router
 * `Metadata`, at parity: title, description, keywords, canonical (the REAL
 * path), og/twitter, and `robots` (`SEOHead`'s default `index,follow`; pass
 * `robots: "noindex, nofollow"` for a per-viewer page).
 */
export function pageMetadata(seo: SEOHeadProps, overrides: Partial<SEOHeadProps> = {}): Metadata {
  const { title, description = DEFAULT_DESCRIPTION, keywords = DEFAULT_KEYWORDS, image = DEFAULT_IMAGE, url, canonical, ogType = "website", robots } = {
    ...seo,
    ...overrides,
  };
  const pageUrl = url ?? `${SITE_URL}/`;
  return {
    title,
    description,
    keywords,
    alternates: { canonical: canonical ?? pageUrl },
    robots: robotsFrom(robots),
    openGraph: {
      ...SITE_OPEN_GRAPH,
      title,
      description,
      url: pageUrl,
      images: [{ url: image }],
      type: ogType === "profile" ? "profile" : "website",
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
