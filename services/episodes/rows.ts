import { sql } from "drizzle-orm";
import { episodes } from "@/db/schema";
import type { Episode } from "@/interfaces/episode";

/** The `episodes` columns a page renders (the hero, the Featured Episode), never more. */
export const EPISODE_FIELDS = {
  id: episodes.id,
  podcastId: episodes.podcastId,
  guid: episodes.guid,
  slug: episodes.slug,
  title: episodes.title,
  description: episodes.description,
  aiSummary: episodes.aiSummary,
  datePublished: episodes.datePublished,
  durationSeconds: episodes.durationSeconds,
  audioUrl: episodes.audioUrl,
  episodeUrl: episodes.episodeUrl,
  imageUrl: episodes.imageUrl,
  youtubeUrl: episodes.youtubeUrl,
  transcriptStatus: episodes.transcriptStatus,
  campaignGuestProfileId: episodes.campaignGuestProfileId,
  categories: episodes.categories,
  tags: episodes.tags,
  isFeaturedOnPod: episodes.isFeaturedOnPod,
};

/** A selected row (a left join leaves every column but the id nullable). */
interface EpisodeFields {
  id: string;
  podcastId: string | null;
  guid: string | null;
  slug: string | null;
  title: string | null;
  description: string | null;
  aiSummary: string | null;
  datePublished: string | null;
  durationSeconds: number | null;
  audioUrl: string | null;
  episodeUrl: string | null;
  imageUrl: string | null;
  youtubeUrl: string | null;
  transcriptStatus: string | null;
  campaignGuestProfileId: string | null;
  categories: string[] | null;
  tags: string[] | null;
  isFeaturedOnPod: boolean | null;
}

/** A selected row in the app's `Episode` shape (snake case, as the sections render it). */
export function toEpisode(e: EpisodeFields): Episode {
  return {
    id: e.id,
    podcast_id: e.podcastId as string,
    guid: e.guid as string,
    slug: e.slug as string,
    title: e.title as string,
    description: e.description,
    ai_summary: e.aiSummary,
    date_published: e.datePublished,
    duration_seconds: e.durationSeconds,
    audio_url: e.audioUrl,
    episode_url: e.episodeUrl,
    image_url: e.imageUrl,
    youtube_url: e.youtubeUrl,
    transcript_status: e.transcriptStatus as Episode["transcript_status"],
    campaign_guest_profile_id: e.campaignGuestProfileId,
    categories: e.categories ?? undefined,
    tags: e.tags ?? undefined,
    is_featured_on_pod: e.isFeaturedOnPod ?? false,
  };
}

/**
 * A display blurb of an episode description: the catalog stores the full show notes, so lists and
 * metadata cut here. Short text unchanged; otherwise cut at a word boundary (when one falls past 60%
 * of `max`, else hard) with an ellipsis; `undefined` for no text.
 */
export function episodeExcerpt(text: string | null | undefined, max: number): string | undefined {
  if (!text) return undefined;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A list shows a blurb of this many characters; the episode page shows the full notes. */
export const LIST_EXCERPT_CHARS = 300;

/** A list's description column: one character past the blurb, so `listExcerpt` knows to cut, never the whole notes. */
export const listDescriptionColumn = sql<string | null>`left(${episodes.description}, ${LIST_EXCERPT_CHARS + 1})`;

/** The blurb a list shows. */
export function listExcerpt(text: string | null | undefined): string | undefined {
  return episodeExcerpt(text, LIST_EXCERPT_CHARS);
}
