/**
 * The ranked pledger board for one nomination (S4).
 *
 * A separate file rather than an addition to `interfaces/pledge.ts` for a scheduling
 * reason, not a design one: P5 splits pledging across three tracks and
 * `interfaces/pledge.ts` belongs to the one reworking the dashboard's allowed-actions
 * shape. These types are additive and have no relationship to that change, so they live
 * where they cannot collide with it. Folding them into `interfaces/pledge.ts` is a
 * follow-up worth doing once the phase lands.
 */

export interface NominationPledgeLeaderboardEntry {
  /** 1-based position. Amount descending, ties to the earlier pledge. */
  rank: number;
  /**
   * `profiles.id`, or null when the account was deleted (`backer_id` is
   * `ON DELETE SET NULL`, and the pledge outlives the account). A client compares this
   * against its own profile id to mark its row, the same device the boost rotator uses.
   */
  backer_id: string | null;
  /** profiles name -> the `customer_name` snapshot -> a generic label. Never an email. */
  display_name: string;
  /**
   * RAW `profiles.image_url`.
   *
   * Resolve it through `renderableImage(url, "person")` (or `getAvatarImageUrl` BEFORE
   * `imageUrlOr`): this column frequently holds a bare filename, and `imageUrlOr` alone renders
   * the podcast placeholder on a person's face (g66/g67).
   */
  avatar_url: string | null;
  /** Summed across this backer's board-eligible pledges on this nomination. */
  total_amount_cents: number;
  first_pledged_at: string;
  /**
   * The earliest pledge that counts, named or not.
   *
   * FALSE FOR EVERY ROW when the genuinely first backer chose not to be named: promoting
   * the second arrival to "first backer" would be a claim about them that is not true.
   * At most one row carries it, so a surface renders "first backer" and never a cohort
   * (P5-R5 cut the founding-spots counter for the same reason).
   */
  is_founder: boolean;
}

export interface NominationPledgeLeaderboard {
  entries: NominationPledgeLeaderboardEntry[];
  /**
   * How many pledgers the board can NAME IN TOTAL, which is NOT `entries.length`.
   *
   * `entries` is truncated by the request's `limit`; this is the size of the whole board,
   * counted by the RPC before that limit. The distinction is the entire point: a surface
   * subtracts this from `unique_backers` to state how many backers chose privacy, so using
   * the returned row count instead describes people who chose to BE NAMED as having chosen
   * the opposite. At the section's default limit of 5, a board of 8 named plus 2 anonymous
   * backers reported "5 more backers are not shown by choice".
   */
  named_backer_count: number;
}
