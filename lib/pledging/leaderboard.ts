import type {
  NominationPledgeLeaderboard,
  NominationPledgeLeaderboardEntry,
} from "@/interfaces/nominationPledgeLeaderboard";

/**
 * A row as `get_nomination_pledge_leaderboard` returns it.
 *
 * Numerics arrive as strings over PostgREST (bigint has no safe JSON form), which is why
 * every count below goes through `Number` rather than being trusted as it lands.
 */
export interface PledgeLeaderboardRow {
  rank: number | string;
  backer_id: string | null;
  display_name: string | null;
  avatar_url: string | null;
  total_amount_cents: number | string;
  first_pledged_at: string;
  is_founder: boolean | null;
  named_backer_total?: number | string | null;
}

/**
 * The RPC's rows as every surface consumes them.
 *
 * ONE MAPPING, because there are now two callers: `/api/v2/podcasts/[id]/pledge-leaderboard`
 * and the nomination page's getServerSideProps, which calls the RPC directly rather than
 * making an HTTP request to our own API from inside a request we are already serving. A
 * second copy would be a second place for `named_backer_count` to be got wrong, and that
 * particular field has already been got wrong once in production.
 */
export function toPledgeLeaderboard(
  rows: PledgeLeaderboardRow[] | null | undefined
): NominationPledgeLeaderboard {
  const entries: NominationPledgeLeaderboardEntry[] = (rows ?? []).map((row) => ({
    rank: Number(row.rank),
    backer_id: row.backer_id ?? null,
    display_name: row.display_name ?? "A backer",
    // RAW profiles.image_url. The client resolves it through getAvatarImageUrl BEFORE
    // imageUrlOr: this column frequently holds a bare filename, and imageUrlOr alone
    // renders the podcast placeholder on a person's face (g66/g67).
    avatar_url: row.avatar_url ?? null,
    total_amount_cents: Number(row.total_amount_cents ?? 0),
    first_pledged_at: row.first_pledged_at,
    is_founder: Boolean(row.is_founder),
  }));

  /*
   * How many pledgers this board can NAME IN TOTAL, read from the RPC's window count and
   * NOT from `entries.length`.
   *
   * The surface compares this against `unique_backers` to say how many backers chose
   * privacy, so counting the RETURNED rows was a disclosure bug rather than an off-by-one:
   * at the section's old limit of 5, a board of 8 named plus 2 anonymous backers reported
   * "5 more backers are not shown by choice" — describing three people who chose to BE
   * NAMED as having chosen the opposite. The count has to come from before the LIMIT.
   *
   * `entries.length` remains the fallback for a database whose RPC predates the window
   * count, where it is the only number available and is right whenever the board is short
   * enough not to have been truncated.
   */
  const namedBackerCount = Number(rows?.[0]?.named_backer_total ?? entries.length);

  return { entries, named_backer_count: namedBackerCount };
}
