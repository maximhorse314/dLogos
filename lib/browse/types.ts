/**
 * Browse pages (/podcasts, /speakers) in the delphi register — shared shapes.
 *
 * Same contract as components/explore-delphi/types.ts: client-safe, image
 * fields RENDER-READY or null (the per-source proxy asymmetry, g66/g67, is
 * resolved once in the loaders), every number a real read.
 */

export type PodcastSortKey = "trending" | "most" | "nominated";
export type SpeakerSortKey = "trending" | "most" | "audience";

export interface BrowsePodcast {
  id: string;
  name: string;
  slug: string;
  /** Render-ready artwork URL, or null → initials fallback. */
  image: string | null;
  nominations: number;
  /** All-time signature count across the show's nominations. */
  votes: number;
  /** Votes inside the 30-day window. 0 means genuinely quiet, not missing. */
  votes30d: number;
  /** Canonical category slugs (normalized — see normalizeCategorySlugs). */
  categories: string[];
  /** Registry domains derived from `categories` — drives pills + shelves. */
  domains: string[];
  /**
   * False when the row came from SEARCH, which returns identity and no counts.
   * The card omits its fact row rather than printing 0 over a show or a person
   * with thousands of votes. Absent means the counts are real.
   */
  countsKnown?: boolean;
  href: string;
}

export interface BrowseSpeaker {
  id: string;
  /** profiles.slug — the canonical URL identifier; may be null on legacy rows. */
  slug: string | null;
  /** Canonical lowercase, no `@`. May be empty for X-less speakers. */
  xHandle: string;
  name: string;
  image: string | null;
  /** All-time signature count for this speaker. */
  votes: number;
  /** Real 7-day signature count (the RPC's votes_count_period window). */
  votes7d: number;
  /** Signatures in the last 30 days (the rails' "this month"); absent where a source has no such window. */
  votes30d?: number;
  followers: number;
  categories: string[];
  domains: string[];
  /**
   * False when the row came from SEARCH, which returns identity and no counts.
   * The card omits its fact row rather than printing 0 over a show or a person
   * with thousands of votes. Absent means the counts are real.
   */
  countsKnown?: boolean;
  href: string;
}

/** Nomination rows for rails/closer — the explore shape, re-exported so the
 *  browse pages depend on one module. */
export type { ExploreNomination, ExploreTag } from "@/lib/explore/types";

/** A toolbar filter pill. `key` is what filters/toggles; `label` is display
 *  text — for domain pills (both the /speakers frequency-derived set and the
 *  /explore + /podcasts FEATURED_DOMAINS fixed set) they're the same value. */
export interface BrowsePillOption {
  key: string;
  label: string;
  count: number;
}

export interface BrowseTotals {
  podcasts: number;
  speakers: number;
  nominations: number;
  votes: number;
}

export interface PodcastsBrowseData {
  totals: BrowseTotals;
  /** All-time top shows by nomination activity, categories joined on. */
  podcasts: BrowsePodcast[];
  /** Curated up-and-coming rotation (featured_index) — the discovery rail. */
  emerging: BrowsePodcast[];
  /** Pairs for the closer band. */
  closerPairs: import("@/lib/explore/types").ExploreNomination[];
  /** FEATURED_DOMAINS with real counts against `podcasts` — the explore
   *  precedent: fixed order, drives both the toolbar pills and the first-N
   *  domain shelves. */
  tags: import("@/lib/explore/types").ExploreTag[];
}

export interface SpeakersBrowseData {
  totals: BrowseTotals;
  /** All-time most requested speakers (votes_count sort, wide). */
  speakers: BrowseSpeaker[];
  /** 7-day trending set (votes_count_period sort) — its own RPC ranking. */
  trending: BrowseSpeaker[];
  /** Hottest nominations this month — the "where they're wanted" rail. */
  hottest: import("@/lib/explore/types").ExploreNomination[];
  closerPairs: import("@/lib/explore/types").ExploreNomination[];
  /** The instant `hottest`'s activity was read; every age is relative to it (g116). */
  activityAsOf: string;
}
