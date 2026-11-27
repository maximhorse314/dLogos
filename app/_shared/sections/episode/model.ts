import type { Episode, EpisodeRatingSummary } from "@/interfaces/episode";
import { formatMs } from "@/lib/episodes/time";
import type { CampaignGuest, EpisodeBreakdown, EpisodeCommentRow, EpisodeStats } from "./reads";

/**
 * The hero's reads. Each page decides each one's tier: the episode page reads the counts and
 * the rating live and the rest cached; the podcast page's Featured Episode reads all of them
 * cached. The viewer's saves are a viewer slot (`episode-saves:<id>`, `viewerHoles.tsx`).
 */
export interface EpisodeHeroData {
  stats: () => Promise<EpisodeStats>;
  ratings: () => Promise<EpisodeRatingSummary>;
  campaignGuest: () => Promise<CampaignGuest | null>;
  breakdown: () => Promise<EpisodeBreakdown>;
  comments: () => Promise<EpisodeCommentRow[]>;
}

/**
 * What the episode hero needs to render — the episode page builds one from its page model, the
 * podcast page one per featured episode. Decided on the server; the hero never re-decides it.
 */
export interface EpisodeHeroModel {
  podcast: { slug: string; name: string; image_url: string | null };
  episode: Episode;
  data: EpisodeHeroData;
  dateLabel: string;
  durationLabel: string;
  /** Where the player starts (the episode page's player reads `?t=` itself: `fromUrl`). */
  momentSeconds: number | null;
}

/** The hero's meta line: the air date and the running time. */
export function episodeLabels(episode: Pick<Episode, "date_published" | "duration_seconds">): { dateLabel: string; durationLabel: string } {
  return {
    dateLabel: episode.date_published ? new Date(episode.date_published).toLocaleDateString("en-US") : "",
    durationLabel: episode.duration_seconds ? formatMs(episode.duration_seconds * 1000) : "",
  };
}

/** `?description=1` on the episode page: its description opens expanded (a summary card's way in;
 *  `PageEffects` applies it as a URL flag, so the saved page stays the same for every URL). */
export const DESCRIPTION_OPEN_PARAM = "description";
/** The hero's summary + description block, scrolled to by `#description`. */
export const DESCRIPTION_ANCHOR = "description";

/**
 * A way into one part of the episode page (`href`): the summary opens the hero's
 * description block expanded; the takeaways and the fact check are its sections.
 */
export function episodeSectionHref(href: string, section: "summary" | "takeaways" | "fact-check"): string {
  return section === "summary" ? `${href}?${DESCRIPTION_OPEN_PARAM}=1#${DESCRIPTION_ANCHOR}` : `${href}#${section}`;
}

/** The canonical episode page path. */
export function episodePath(podcastSlug: string, episodeSlug: string): string {
  return `/podcasts/${podcastSlug}/episodes/${episodeSlug}`;
}
