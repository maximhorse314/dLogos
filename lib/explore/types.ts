/**
 * Explore (delphi restyle) — shared shapes.
 *
 * Everything here is client-safe: the server loader (lib/load-explore-delphi.ts)
 * imports FROM this file, never the other way round, so no server-only module
 * can leak into the client bundle through a type import.
 *
 * Image fields are RENDER-READY (already resolved through the avatar chain and
 * `lib/images/renderable` on the server) or null. Components never resolve them
 * themselves: the per-source asymmetry (g66/g67) is resolved once, in the loader.
 */

import type { NominationActivity } from "@/lib/nomination/activityTypes";

export type SortKey = "trending" | "most" | "new";

export interface ExploreNomination {
  /** `${podcastId}:${xHandle}` — stable across renders; React key + vote key. */
  id: string;
  /** The podcast UUID — the share chokepoint's guest target requires it. */
  podcastId: string;
  guest: string;
  /** Render-ready avatar URL, or null → initials fallback. */
  guestImage: string | null;
  /** Canonical lowercase, no `@`. Guest URLs on it 308-redirect to the slug. */
  xHandle: string;
  /**
   * The nominee's canonical profiles.slug — what guest URLs are keyed on.
   *
   * Carried for the VOTE TARGET, not for the link: the nominate flow locks the
   * pair only when `identityToSpeaker` can key the speaker, and its key is
   * `slug || handle`. A handle-only target therefore drops an X-less nominee
   * back into the full pair picker even though the card knew exactly who they
   * were.
   */
  nomineeSlug?: string | null;
  /**
   * The nominee's profiles.id, when the loader could resolve it from the slug.
   *
   * Carried because it is the only identity an X-LESS nominee has: their
   * `xHandle` is the empty string, so anything keyed on a handle (the money
   * hovers, the activity ticker) is silently blank for them, which reads as a
   * quiet nomination rather than a missing lookup (g132).
   */
  nomineeProfileId?: string | null;
  podcast: string;
  podcastSlug: string;
  /** Render-ready artwork URL, or null → initials fallback. */
  podcastImage: string | null;
  /** All-time signature count (10-year RPC window). */
  votes: number;
  /** Real 7-day signature count. 0 means genuinely quiet this week. */
  votes7d: number;
  /** The show's category slugs. Kept for other consumers; no longer what the
   *  toolbar filters/shelves on — see `domains`. */
  tags: string[];
  /** Registry domains derived from `tags` — drives the toolbar pills + shelves. */
  domains: string[];
  href: string;
  /**
   * The public pledge position, ABSENT when this nomination has none (P6a U2).
   *
   * Two optional scalars rather than a nested object, because g87 is the failure
   * this shape defends against: several read paths in this repo re-assemble a
   * response field by field, so a new column is silently dropped and the surface
   * renders empty forever while looking wired. Scalars declared on the interface
   * make the omission visible; there is no object to forget to spread.
   *
   * The money badges lead with the amount and hand the who to their hover, so an
   * incomplete one is inert rather than misleading.
   */
  pledgeTotalCents?: number;
  pledgeBackerCount?: number;
  /** The public boost position, ABSENT at zero — same both-or-neither shape. */
  boostTotalCents?: number;
  boostBackerCount?: number;
  /**
   * The nomination's own recent activity, for the card's ticker. ABSENT when
   * the pairing is quiet or the read failed — the card reserves the line either
   * way and states nothing it was not given.
   */
  activity?: NominationActivity[];
}

export interface ExplorePodcastCard {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  nominations: number;
  votes: number;
  /** Votes inside the rail's 30-day window — the "moving now" number. */
  votesPeriod: number;
  href: string;
}

export interface ExploreSpeakerCard {
  handle: string;
  name: string;
  image: string | null;
  votes: number;
  /** Windowed vote count (get_user_list's votes_count_period). Null when the loader didn't carry one, never coerced to 0. */
  votesPeriod: number | null;
  href: string;
}

export interface ExploreQuestionCard {
  id: string;
  text: string;
  votes: number;
  guest: string;
  guestImage: string | null;
  podcast: string;
  podcastImage: string | null;
  href: string;
}

export interface ExploreTag {
  slug: string;
  label: string;
  count: number;
}

export interface FilterState {
  sort: SortKey;
  tags: readonly string[];
  query: string;
}

/** The full SSR payload for /explore. Every number in it is a real read. */
export interface ExploreDelphiData {
  totals: { podcasts: number; speakers: number; nominations: number; votes: number };
  /** Grid set: all-time top nominations with the 7-day count joined on. */
  nominations: ExploreNomination[];
  /** 30-day window set — the "Rising this month" rail. */
  rising: ExploreNomination[];
  /** Real creation-date order (first_vote_at desc) — the "New" sort's pool. */
  newest: ExploreNomination[];
  podcasts: ExplorePodcastCard[];
  speakers: ExploreSpeakerCard[];
  questions: ExploreQuestionCard[];
  tags: ExploreTag[];
  /**
   * The instant the activity above was read. Every relative age on the page is
   * measured against it rather than the wall clock: this payload is SSR'd and
   * CDN-cached, so a `Date.now()` during render disagrees between server and
   * client and hydration bails (g116).
   */
  activityAsOf: string;
}
