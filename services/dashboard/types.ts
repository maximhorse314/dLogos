import type { PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import type { ActivityRow, RankedNomination } from "@/services/discovery";
import type { NominationFavorite } from "@/services/favorites";
import type { NominationPledgeTotalsRow } from "@/services/pledges";
import type { MyBoostRow, NominationBoostRow } from "@/services/boosts";
import type { WatchlistItem } from "@/services/episodes";
import type { ViewerAccount } from "@/services/profiles";
import type { ViewerVotes } from "@/services/votes";
import type { PledgeContract } from "@/interfaces/pledge";
import type { NominationActivity } from "@/lib/nomination/activityTypes";

/** The verified viewer a home bundle answers for (the identity cookie's profile id and address). */
export interface HomeViewer {
  profileId: string;
  email: string | null;
}

/** How many of the fan's newest favourites the dashboard reads (its campaigns). */
export const HOME_FAVORITES = 50;
/** The fan's own activity rows the board reads (the five pages of ten it always read). */
export const HOME_ACTIVITY_ROWS = 50;
/** The watchlist the board reads (`listWatchlist`'s). */
export const HOME_WATCHLIST = { kind: "watchlist", limit: 24 } as const;
/** The window the board's "this week" counts. */
export const HOME_WEEK_DAYS = 7;
/** Favourited shows the suggestions draw on, and the suggestions shown. */
export const HOME_SUGGESTION_SHOWS = 6;
export const HOME_SUGGESTIONS = 8;

/**
 * THE BOARD BUNDLE (viewer tier): everything the dashboard's board renders for one fan, keyed by the
 * verified viewer. Each part is the owning service's read, by the fan's favourites resolved in the
 * same statement.
 */
export interface HomeBoardBundle {
  /** The fan's account (the greeting's first name); null when the profile is gone. */
  account: ViewerAccount | null;
  /** The fan's newest favourites (`HOME_FAVORITES`), each with its show and nominee. */
  favorites: NominationFavorite[];
  /** The fan's own activity, newest first (`HOME_ACTIVITY_ROWS`), and how much there is. */
  activity: { rows: ActivityRow[]; total: number };
  /** Which favourites the fan signed and each one's signature count; null when they have none to ask about. */
  votes: ViewerVotes | null;
  /** Each favourite's signatures (all time and this week), hidden nominations left out. */
  facts: RankedNomination[];
  /** The favourites' public pledge totals and paid boost rows (the grids' money rule). */
  pledgeTotals: NominationPledgeTotalsRow[];
  boostRows: NominationBoostRow[];
  /** The fan's own completed boosts. */
  boosts: MyBoostRow[];
  /** The fan's watchlist. */
  watchlist: WatchlistItem[];
  /** Each favourite's ticker lines, by `nominationActivityKey`. */
  tickers: Record<string, NominationActivity[]>;
  /** The fan's own pledges, newest first, read only for a verified backer; null when not read (the island reads them with the fan's token). */
  pledges: PledgeContract[] | null;
}

/** THE SUGGESTIONS BUNDLE (viewer tier): the fan's personal suggestions, ranked, and their tickers. */
export interface HomeSuggestionsBundle {
  /** The nominations of the fan's favourite shows (`HOME_SUGGESTION_SHOWS`), ranked by the recommendation rule, the first `HOME_SUGGESTIONS`. */
  personalized: RankedNomination[];
  /** Each of those cards' ticker lines, by `nominationActivityKey`. */
  tickers: Record<string, NominationActivity[]>;
  /** Each of those cards' pledge offer's facts, by `${podcastId}:${nomineeProfileId}` (their Vote's step). */
  offers: Record<string, PledgeOfferInput>;
}
