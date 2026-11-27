import type { KOLActivity } from "@/interfaces/petition";
import { PROFILE_PAGE_LIMITS } from "@/lib/profile/pageLimits";

/**
 * THE SPEAKER VIEW'S SIZES AND SHAPES. Its reads are the page's statements (`loaders/page.ts`): the
 * board (`loadSpeakerBoard`), the content statement's activity, campaigns, Featured Fans and voices,
 * the play statement's Spin and Swipe, the live statement's stats line.
 */

/** "Where Fans Want X Next" — the Pages hook's page size. */
export const BOARD_PAGE_SIZE = PROFILE_PAGE_LIMITS.board;
/** "Load More" pages the board renders at once (a bound on one read, 60 rows). */
export const BOARD_MAX_PAGE = 5;
/** "Featured Fans" — `useSpeakerTopFans({ limit: 10 })`. */
export const TOP_FANS_LIMIT = PROFILE_PAGE_LIMITS.topFans;

/**
 * The activity AROUND the speaker (votes for them, fans favoriting them), its first page: the hero
 * ticker and "Recent Activity". Read by the VIEW, not by node_type: a fan forced to the speaker view
 * (`?v=speaker`) still gets the votes for them. Keyed by profile id in SQL, so an X-less speaker has one
 * too; nothing on a hidden pair.
 */
export interface SpeakerActivityFeed {
  feed: KOLActivity[];
  /** The year the read ran in, for the rows' dates (a cached render cannot read the clock). */
  year: number;
}
