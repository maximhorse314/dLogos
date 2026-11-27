import type { Metadata } from "next";
import type { Podcast } from "@/interfaces/podcast";
import { SITE_URL } from "@/lib/seo";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { stripHtml } from "@/utils/stripHtml";
import { SITE_OPEN_GRAPH } from "@/app/_shared/lib/metadata";

/**
 * The page's `<head>`, at parity with the Pages route's `V3PodcastPage` `<Head>`:
 * same title, description, canonical, og/twitter cards and the artwork as
 * favicon; indexable, like the Pages route.
 */
export function podcastMetadata(podcast: Podcast, shareImageUrl: string): Metadata {
  const url = `${SITE_URL}/podcasts/${podcast.slug}`;
  const title = podcast.hero_title ? `${podcast.hero_title} | ${podcast.name}` : `${podcast.name} — dLogos`;
  const description =
    stripHtml(podcast.description).slice(0, 160) || `Suggest and vote for guests you want to see on ${podcast.name}.`;
  const art = unwrapProxiedImage(podcast.image_url ?? "");
  const image = shareImageUrl || unwrapProxiedImage(podcast.seo_image_url ?? "") || art || undefined;

  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { ...SITE_OPEN_GRAPH, type: "website", url, title, description, ...(image ? { images: [image] } : {}) },
    twitter: { card: "summary_large_image", title, description, ...(image ? { images: [image] } : {}) },
    ...(art ? { icons: { icon: art, apple: art } } : {}),
  };
}
