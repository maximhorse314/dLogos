import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonOne, jsonRows, runBundle } from "@/db/bundle";
import { fanActivityColumns, toFeedPage } from "@/services/discovery";
import { rankNominationsQuery, toRankedNomination } from "@/services/discovery/rankings";
import { toNominationFavorite, type NominationFavorite } from "@/services/favorites";
import { BACKER_PLEDGES_ORDER, backerPledgeContractsQuery, nominationPledgeTotalsQuery, toBackerPledgeContract, toNominationPledgeTotalsRow, verifiedBackerRef } from "@/services/pledges";
import { paidBoostRowsQuery, paidBoostsQuery, toMyBoostRow, toNominationBoostRow } from "@/services/boosts";
import { savedEpisodesQuery, toWatchlistItem } from "@/services/episodes";
import { viewerAccountQuery, type ViewerAccount } from "@/services/profiles";
import { pairCountsQuery, toViewerVotes, viewerVotedQuery, type RawPairRow } from "@/services/votes";
import { favoritePairsSql, favoritesCte, tickerColumn, toTickers } from "./parts";
import { HOME_ACTIVITY_ROWS, HOME_FAVORITES, HOME_WATCHLIST, HOME_WEEK_DAYS, type HomeBoardBundle, type HomeViewer } from "./types";

/** The favourites a pair-keyed read asks about: every row that names its show and nominee. */
export const favoritePairs = (favorites: readonly NominationFavorite[]) =>
  favorites.filter((f) => f.podcast_id && f.nominee_profile_id).map((f) => ({ podcastId: f.podcast_id, nomineeProfileId: f.nominee_profile_id }));

const ACTIVITY = { page: 1, perPage: HOME_ACTIVITY_ROWS };

type Row = Record<string, unknown>;
const rows = (value: unknown) => (value as Row[] | null) ?? [];

/**
 * THE BOARD BUNDLE (viewer tier; `types.ts`), ONE statement: what the dashboard's board, next actions and
 * watchlist render for the verified viewer (`profileId`, `email` MUST be server-verified; never cached,
 * never shared between viewers). Every part is its owning service's builder, keyed by the viewer or by
 * their favourites, which the statement reads once as a CTE (`favs`): the account, the favourites with
 * their shows and nominees, the fan's own activity (and how much there is), which favourites they signed
 * and each one's count, each favourite's signatures this week (hidden nominations left out), the
 * favourites' public pledge totals and paid boost rows, the fan's completed boosts, their watchlist, the
 * favourites' tickers and, only for a `backer` (the Supabase user a deep sign-in verified, still linked to
 * the profile: `verifiedBackerRef`), the fan's own pledges.
 */
export async function getHomeBoard(db: Db, { profileId, email, backer = null }: HomeViewer & { backer?: string | null }): Promise<HomeBoardBundle> {
  const fav = favoritesCte(db, profileId);
  const pairs = favoritePairsSql(fav);
  const voted = viewerVotedQuery(db, { viewer: { profileId, email }, pairs });
  const row: Row = await runBundle(
    db,
    {
      account: jsonOne(viewerAccountQuery(db, { profileId })).as("account"),
      favorites: jsonRows(sql`${fav}`, sql`s.n`).as("favorites"),
      ...fanActivityColumns(db, "activity", { profileId, ...ACTIVITY }),
      voted: (voted ? jsonRows(voted) : sql`'[]'::json`).as("voted"),
      counts: jsonRows(pairCountsQuery(db, { pairs })).as("counts"),
      facts: jsonRows(rankNominationsQuery(db, { pairs, sort: "votes", recentDays: HOME_WEEK_DAYS, limit: HOME_FAVORITES })).as("facts"),
      pledge_totals: jsonRows(nominationPledgeTotalsQuery(db, { pairs })).as("pledge_totals"),
      boost_rows: jsonRows(paidBoostRowsQuery(db, { pairs })).as("boost_rows"),
      boosts: jsonRows(paidBoostsQuery(db, { profileId }), sql`s.n`).as("boosts"),
      watchlist: jsonRows(savedEpisodesQuery(db, { profileId, ...HOME_WATCHLIST }), sql`s.n`).as("watchlist"),
      tickers: tickerColumn(db, "tickers", pairs),
      pledges: (backer ? jsonRows(backerPledgeContractsQuery(db, verifiedBackerRef(profileId, backer)), BACKER_PLEDGES_ORDER) : sql`null::json`).as("pledges"),
    },
    [fav],
  );
  const favorites = rows(row.favorites).map(toNominationFavorite);
  const asked = favoritePairs(favorites);
  const activity = toFeedPage(row, "activity", ACTIVITY);
  return {
    account: (row.account as ViewerAccount | null) ?? null,
    favorites,
    activity: { rows: activity.rows, total: activity.total },
    // As `listViewerVotes` answers (it asks nothing for a fan without favourites).
    votes: asked.length ? toViewerVotes(asked, rows(row.voted) as unknown as RawPairRow[], rows(row.counts) as unknown as RawPairRow[]) : null,
    facts: rows(row.facts).map((r) => toRankedNomination(r as Parameters<typeof toRankedNomination>[0])),
    pledgeTotals: rows(row.pledge_totals).map((r) => toNominationPledgeTotalsRow(r as Parameters<typeof toNominationPledgeTotalsRow>[0])),
    boostRows: rows(row.boost_rows).map((r) => toNominationBoostRow(r as Parameters<typeof toNominationBoostRow>[0])),
    boosts: rows(row.boosts).map((r) => toMyBoostRow(r as unknown as Parameters<typeof toMyBoostRow>[0])),
    watchlist: rows(row.watchlist).map(toWatchlistItem),
    tickers: toTickers(rows(row.tickers), asked),
    pledges: backer ? rows(row.pledges).map(toBackerPledgeContract) : null,
  };
}
