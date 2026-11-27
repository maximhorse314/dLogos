/**
 * The Dialogue Wall's cards: real production nominations, and nothing else.
 *
 * The wall used to carry a second kind of card, speculative pairings with no
 * nomination behind them. Those are gone: the wall is a view onto what is
 * actually open, so every card has a real vote count, a real nomination page,
 * and a vote button that really votes.
 *
 * Live rows are fetched from prod at runtime (see wallLogic::mapLiveNominations
 * and pages/api/prototypes/dialogue-wall-nominations.ts). The snapshot built
 * here from the landing prototype's data.ts is the FALLBACK for when that fetch
 * cannot be reached, never the source.
 */

import { NOMINEES } from "@/prototypes/delphi-landing/components/data";
import { LOW_RES_WALL_EXCLUDE } from "@/prototypes/delphi-landing/components/logic";

export const WALL_TOPICS = [
  "All",
  "AI",
  "Culture",
  "Craft",
  "Sport",
  "Climate",
  "Money",
  "Media",
] as const;

export type WallTopic = (typeof WALL_TOPICS)[number];

/** Every topic except the "All" pill, i.e. the ones a card can actually carry. */
export const FILTERABLE_TOPICS = WALL_TOPICS.filter((t) => t !== "All") as Exclude<
  WallTopic,
  "All"
>[];

/**
 * One nomination on the wall. The field set is deliberately the one the vote
 * and share chokepoints need: casting a vote requires the podcast UUID and the
 * nominee's x_handle, so a card that cannot supply them cannot vote and does
 * not belong on the wall.
 */
export interface WallCard {
  /** `${podcastId}:${xHandle}` — stable across renders, and the vote key. */
  id: string;
  /** The podcast UUID. The vote and share chokepoints both require it. */
  podcastId: string;
  guest: string;
  /** Raw URL; components resolve it through the proxy exactly once. */
  guestImage: string | null;
  /** Canonical lowercase, no `@`. */
  xHandle: string;
  podcast: string;
  podcastSlug: string;
  podcastImage: string | null;
  /** The real signature count. */
  votes: number;
  /** The real nomination page. */
  href: string;
  /**
   * Optional. Only the nominations in LIVE_NAME_TOPICS have a real editorial
   * category; the rest get a mock one from wallLogic::categoryOf.
   */
  topic?: Exclude<WallTopic, "All">;
}

/**
 * A card needs enough standing to read as a real campaign rather than an empty
 * one. Same floor the landing's nomination grid uses.
 */
export const LIVE_MIN_VOTES = 20;

/**
 * Editorial topic for the nominations we have actually classified, keyed by
 * DISPLAY NAME. Name rather than handle because the wall's rows come from the
 * prod API, where a person is identified by name and slug, and because handles
 * are unguessable (@itsdeaann is Dean Withers, @lily4liberty is Lily Tang
 * Williams — four of these were wrong when this map was handle-keyed and the
 * cards silently vanished).
 *
 * A name that is absent is not an error: that card gets a mock category. See
 * wallLogic::categoryOf, which is the seam to delete when nominations carry
 * real taxonomy.
 */
export const LIVE_NAME_TOPICS: Record<string, Exclude<WallTopic, "All">> = {
  "Michael Saylor": "Money",
  "Richard Heart": "Money",
  "Anand Mahindra": "Money",
  "Elon Musk": "AI",
  "Leemon Baird": "AI",
  "Karl Friston": "AI",
  "Lily Tang Williams": "Culture",
  "Dean Withers": "Culture",
  "DataRepublican (small r)": "Media",
};

/**
 * The FALLBACK wall, from the landing prototype's snapshot. Same rules as the
 * live mapper: dedupe by person, drop the faces the wall cannot carry (one
 * blurs at card size, one 404s upstream), keep real standing, sort by it.
 *
 * NOTE the snapshot has no podcast UUID, so these rows cannot vote — the
 * fallback is a legible wall, not a working one. It is only reached when the
 * live fetch fails, and the card disables its vote button when podcastId is
 * empty rather than opening a flow that cannot complete.
 */
export const FALLBACK_CARDS: WallCard[] = (() => {
  const seen = new Set<string>();
  const out: WallCard[] = [];
  for (const n of NOMINEES) {
    if (seen.has(n.handle) || LOW_RES_WALL_EXCLUDE.has(n.handle)) continue;
    if (n.votes < LIVE_MIN_VOTES) continue;
    seen.add(n.handle);
    out.push({
      id: `fallback:${n.handle}`,
      podcastId: "",
      guest: n.name,
      guestImage: n.imageUrl,
      xHandle: n.handle,
      podcast: n.showName,
      podcastSlug: n.showSlug,
      podcastImage: n.showImageUrl,
      votes: n.votes,
      href: n.href,
      topic: LIVE_NAME_TOPICS[n.name],
    });
  }
  return out.sort((x, y) => y.votes - x.votes);
})();
