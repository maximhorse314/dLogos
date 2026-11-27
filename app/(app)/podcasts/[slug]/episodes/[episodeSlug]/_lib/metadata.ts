import type { Metadata } from "next";
import type { Episode } from "@/interfaces/episode";
import { SITE_URL } from "@/lib/seo";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { formatMs } from "@/lib/episodes/time";
import { episodeExcerpt } from "@/services/episodes";
import type { GatePodcast } from "./loaders";
import type { EpisodeRatingSummary } from "@/interfaces/episode";
import { SITE_OPEN_GRAPH } from "@/app/_shared/lib/metadata";
import { loadOgImage } from "@/app/_shared/share/ogImage";

/**
 * The page's `<head>`, at parity with the Pages route's `<Head>`: same title, description,
 * canonical, og/twitter cards; indexable. A `?t=` moment link gets its own title ("moment at
 * 1:30") and the moment card as its image (the registry's `episode.moment`, drawn on the
 * server; the artwork until it exists); the canonical stays the episode. Reading `?t=` streams
 * the head (a detail page's allowed metadata read, `serverSessionExceptions.ts`).
 */
export async function episodeMetadata(podcast: GatePodcast, episode: Episode, momentSeconds: number | null = null): Promise<Metadata> {
  const url = `${SITE_URL}/podcasts/${podcast.slug}/episodes/${episode.slug}`;
  const title =
    momentSeconds !== null ? `${episode.title} — moment at ${formatMs(momentSeconds * 1000)} | dLogos` : `${episode.title} — ${podcast.name} | dLogos`;
  const raw = episode.description ?? `Listen to ${episode.title} from ${podcast.name}.`;
  const description = raw.length > 160 ? raw.slice(0, 157) + "…" : raw;
  const artwork = unwrapProxiedImage(episode.image_url ?? podcast.image_url ?? "") || `${SITE_URL}/logo_meta.jpg`;
  const image =
    momentSeconds !== null
      ? (await loadOgImage({ page: "episode", ids: { podcast: podcast.slug, episode: episode.slug } }, { t: String(Math.floor(momentSeconds)), fallbacks: [artwork] })).url
      : artwork;

  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { ...SITE_OPEN_GRAPH, type: "website", url, title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** The head while the gate could not run (a database blip): the site's, canonical to this URL, never a 404. */
export function unavailableMetadata(podcastSlug: string, episodeSlug: string): Metadata {
  const url = `${SITE_URL}/podcasts/${podcastSlug}/episodes/${episodeSlug}`;
  return { title: "Episode | dLogos", alternates: { canonical: url }, openGraph: { ...SITE_OPEN_GRAPH, type: "website", url } };
}

/** The Pages route's `PodcastEpisode` JSON-LD graph. */
export function episodeJsonLd(podcast: GatePodcast, episode: Episode, rating: EpisodeRatingSummary): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "PodcastEpisode",
    name: episode.title,
    url: `${SITE_URL}/podcasts/${podcast.slug}/episodes/${episode.slug}`,
    partOfSeries: { "@type": "PodcastSeries", name: podcast.name },
    ...(episode.date_published ? { datePublished: episode.date_published } : {}),
    ...(episode.description ? { description: episodeExcerpt(episode.description, 2000) } : {}),
    ...(episode.audio_url ? { associatedMedia: { "@type": "MediaObject", contentUrl: episode.audio_url } } : {}),
    ...(rating.count > 0 && rating.average !== null
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.average,
            ratingCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}
