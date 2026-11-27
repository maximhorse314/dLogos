import type { NominationVideo } from "@/services/media";

export interface FeaturedVideoSplit {
  /** Admin-featured, playable videos — shown to everyone in the strip. */
  featured: NominationVideo[];
  /** Approved-but-unfeatured, playable videos — the admin curation pool. */
  candidates: NominationVideo[];
}

/**
 * Split the approved video list into the admin-featured set (shown publicly in
 * the Featured Videos strip) and the unfeatured candidate pool (shown only to
 * admins so they can promote them). A video must have a mux_playback_id to be
 * playable — a "ready" row can briefly lack one while the Mux webhook lands, so
 * we exclude those from both lists.
 */
export function splitVideosForFeaturedSection(
  videos: NominationVideo[],
): FeaturedVideoSplit {
  const playable = videos.filter((v) => !!v.mux_playback_id);
  return {
    featured: playable.filter((v) => v.is_featured),
    candidates: playable.filter((v) => !v.is_featured),
  };
}
