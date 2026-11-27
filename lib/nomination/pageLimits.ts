/**
 * ONE REGISTRY for every SSR/client fetch limit on the nomination page
 * (pages/podcasts/[slug]/guests/[xHandle]/index.tsx) and the sections it
 * mounts. Before this, each limit was a same-named local const declared
 * inline in that page (SIGNATURES_LIMIT, CATALYSTS_LIMIT, …) with no single
 * place to see them all or reason about which ones scale with device. This
 * is that place — every section's SSR page size lives here, and a value can
 * be a single number (same on every device) or `{ desktop, mobile }` when the
 * client-visible page size actually differs (see resolveDeviceLimit below).
 *
 * Numbers here are deliberately the SMALLEST size that satisfies what the
 * component actually renders on first paint — not a round number picked for
 * safety margin. Raising one back up should come with a comment saying why.
 */
export const NOMINATION_PAGE_LIMITS = {
  /** Supporters "All" tab, page 1 — and the same page size every subsequent
   *  page of All/Comments asks the REST route for. */
  signatures: 6,
  /** Featured tab's own recency-ordered slice (independent of `signatures`). */
  featuredSignatures: 6,
  /** Per type (statement/question) in the Shape section. */
  topics: 5,
  /** Embedded media ("What People Are Saying" testimonial voices). Doubles as
   *  the "Show more voices" increment — each click asks for `page * this`,
   *  not a separate expanded constant. */
  embeddedMedia: 6,
  /** Deep-dive links. */
  deepDiveLinks: 6,
  /** Catalysts grid: 6 cards / 2 rows on desktop (3 columns), 3 on mobile —
   *  matches NominationCatalystsSection's own DESKTOP_PAGE_SIZE/MOBILE_PAGE_SIZE. */
  catalysts: { desktop: 6, mobile: 3 },
  /** Updates: 2 shown initially; "Show more" reveals the rest of whatever the
   *  (unpaginated) /updates endpoint already returned — see NominationUpdatesSection. */
  updates: 2,
  /** Featured videos carousel — it has no cap of its own and renders every
   *  video it's given, so this IS the display cap. */
  featuredVideos: 6,
  /** "More voices on [podcast]" — RelatedNominations shows 3 cards max
   *  (3-wide desktop carousel; index.tsx additionally `.slice(0, 3)`s), so
   *  fetching more than 3 is pure waste. */
  otherNominees: 3,
  /** "Where else should appear" — same 3-card cap as otherNominees, over a
   *  different source (nominations of this guest on OTHER podcasts). */
  crossPodcastVotes: 3,
  /** Podcast/nomination activity marquee. Used for BOTH the SSR seed and any
   *  client refetch (one cache entry, one limit — no separate refetch tier). */
  activityFeed: { desktop: 10, mobile: 5 },
  /**
   * Pledge board — a PODIUM size now, not a completeness ceiling. The
   * 2026-08-19 incident (a low-ranked pledger vanishing from the sticky
   * rail while still counting in the total) was the rail using this ranked,
   * capped list as a point lookup — the wrong tool. That's fixed properly:
   * get_nomination_pledged_profile_ids attaches a correct pledge amount
   * directly onto each visible signature row, regardless of rank (see the
   * nomination page's `supporterRows` useMemo). This read now only serves
   * the always-visible backer hexagon stack (`max={7}`, the deepest of the
   * three consumers), its activity list (slices to 8), and the Pledging
   * tab's honestly-labeled "top N of M" view (reveals 6 at a time) — so it
   * was capped to 7, the deepest cap anything actually needs, down from 50.
   *
   * THE VALUE LIVES HERE, not in
   * components/nomination/useNominationPledgeData.ts, which re-exports it as
   * FULL_BOARD_LIMIT for its existing callers. It has to live here: that
   * module is `"use client"`, and a Server Component importing a constant
   * from a client module receives a CLIENT REFERENCE PROXY instead of the
   * value. Passing that to an RPC arg serializes it as `{}`, which Postgres
   * rejects with `invalid input syntax for type integer` — a runtime failure
   * with nothing to catch it at build time, since it type-checks fine.
   */
  pledgeBoard: 7,
  /** Boosting tab's list, and the boost-only (never-signed) source the sticky
   *  rail merges in. A booster who ALSO signed gets their correct amount from
   *  the signature row itself (boosted/boost_amount_cents), regardless of
   *  rank here — same per-row fix as pledges. This list only still matters
   *  for a booster with no signature to carry that flag, so its size is a
   *  presentation choice, not a correctness one. */
  boostList: 10,
  /** The sticky sidebar's merged supporters rail (signatures + boosts +
   *  pledges, ranked by buildSupporterRows). Was defaulting to 20 inside a
   *  scrolling container; this is the whole point of the cap — no internal
   *  scrollbar once the rail itself is this short. */
  stickySupportersRail: 6,
} as const;

type DeviceLimit = number | { desktop: number; mobile: number };

/** Resolve a registry entry against a device classification. A plain number
 *  ignores `isMobile` entirely — only entries that actually vary by device
 *  are shaped as `{ desktop, mobile }`. */
export function resolveDeviceLimit(entry: DeviceLimit, isMobile: boolean): number {
  return typeof entry === "number" ? entry : isMobile ? entry.mobile : entry.desktop;
}
