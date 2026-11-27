/**
 * "Community Highlights" / "What People Are Saying" — the embedded-media
 * section shared by the podcast and nomination pages (and, later, speaker /
 * fan profiles). Keyed by SUBJECT, never by page: the page says whose media,
 * the section knows nothing about page models.
 */

/** Which `show_on_*` flag scopes the rows (`podcast_embedded_media`). */
export type VoicesSurface = "podcast" | "nomination" | "speaker";

export interface VoicesSubject {
  surface: VoicesSurface;
  /** Required for `podcast` and `nomination`. */
  podcastId: string | null;
  /** The nominee / speaker (`nominee_profile_id`) for `nomination` and `speaker`. */
  profileId: string | null;
  /**
   * A nomination named by the route's slugs (its first paint): the statement resolves the pair, so the
   * read starts beside the page's core read. `podcastId` / `profileId` are then null. A swap action,
   * which holds the ids, passes those instead.
   */
  pair: { podcastSlug: string; nomineeSlug: string } | null;
}

/** A media platform. `video` is a direct media file. */
export type VoicesPlatform = "youtube" | "twitter" | "tiktok" | "instagram" | "reddit" | "facebook" | "video";

/** The merged list, one platform, or `others` — the link rows on their own. */
export type VoicesTab = "all" | VoicesPlatform | "others";

export interface VoicesState {
  tab: VoicesTab;
  page: number;
}

/**
 * How the filter row and the empty states render. `filters: "present"` (the default, the
 * podcast page's Community Highlights) offers a pill per platform that has posts and renders
 * nothing when the subject has none. `filters: "every"` (the nomination page, Brian 2026-09-26)
 * offers every platform from the start, each as its brand mark, so the row says which kinds of
 * post belong here before any exist; the section then always renders, and an empty list (the
 * whole section, or one platform) is a dashed box with a "+" (`addAttrs`, the page's own
 * submit door) and `emptyMessage` for "All".
 */
export interface VoicesDisplay {
  filters?: "present" | "every";
  /** `data-*` of the "+" in an empty state (the page's Submit Highlight); omitted → no "+". */
  addAttrs?: Record<string, string>;
  /** The empty "All" message (`filters: "every"`). */
  emptyMessage?: string;
}
