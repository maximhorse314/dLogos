import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { BRAND_CONFIG } from "@/utils/brand";
import { pageMetadata } from "./metadata";

const DEFAULT_TITLE = `${BRAND_CONFIG.dlogos.name} | ${BRAND_CONFIG.dlogos.tagline}`;

/**
 * Metadata for a flow page (an OAuth callback, the password gate): the site
 * defaults `AppLayout`'s `SEOHead` gives those Pages routes (default title,
 * description and og/twitter, `og:url` the site root), an optional title of
 * their own, and `noindex, nofollow` set here rather than inherited, so it
 * survives the cutover flipping `pageMetadata`'s robots. Nothing on these URLs
 * belongs in a search index.
 */
export function flowPageMetadata(path: string, title?: string): Metadata {
  const base = pageMetadata({ title: DEFAULT_TITLE, url: `${SITE_URL}/`, canonical: `${SITE_URL}${path}` });
  return { ...base, ...(title ? { title } : {}), robots: { index: false, follow: false } };
}
