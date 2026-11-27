import { cache } from "react";
import type { RankedNomination } from "@/services/discovery";
import { HOME_SUGGESTIONS, type HomeBoardBundle, type HomeSuggestionsBundle } from "@/services/dashboard";
import { buildNominationBoostTotals, buildNominationPledgeTotals } from "@/lib/pledging/nominationTotals";
import { nominationActivityKey, type NominationActivity } from "@/lib/nomination/activityTypes";
import { toUserActivity } from "@/lib/activity/rows";
import type { TrendingDeck } from "@/app/_shared/lib/trending";
import { recommendedDeck } from "@/app/_shared/lib/recommendedDeck";
import { offerFromInput } from "@/lib/nominate/journeyPledge";
import {
  buildCampaigns,
  stepDatesByCampaign,
  stepsByCampaign,
  updatesForCampaigns,
  type ActivityInput,
  type BoardRow,
  type FavoriteInput,
  type PledgeInput,
} from "../_components/dashboard/lib/fanDataLogic";
import { engagedCampaigns, toSuggestions, toWatchEpisodes } from "../_components/dashboard/lib/dashboardModel";
import type { Campaign, Suggestion, UpdateRow, WatchEpisode } from "../_components/dashboard/lib/types";
import { loadBoardBundle, loadSuggestionsBundle, loadTrending, loadUpdates } from "./loaders";

/**
 * THE DASHBOARD'S ANSWERS, each computed once per request from the read that answers it
 * (docs/playbooks/page.md §2): the board model from the board bundle alone (the board, the next
 * actions and the episodes shelf), the updates from the board model and the site's feed, the
 * suggestions from the board model (what the fan already backs), their own bundle and, only when the
 * fan's shows fall short, the trending deck. The derivations are the Pages hook's rules
 * (`lib/fanDataLogic.ts`, `lib/dashboardModel.ts`).
 */

export interface BoardModel {
  firstName: string;
  /** The server's campaigns; pledge fields are folded in on the client. */
  campaigns: Campaign[];
  episodes: WatchEpisode[];
  /** Nothing backed yet: the onboarding state. */
  empty: boolean;
  /** Each campaign card's ticker lines, by `nominationActivityKey`. */
  activity: Record<string, NominationActivity[]>;
  /** The fan's own pledges, read on the server for a verified backer; null when not read (the island reads them). */
  pledges: PledgeInput[] | null;
}

/** When the page's tickers were read: one instant per request, shared by every card. */
export const homeAsOf = cache((): string => new Date().toISOString());

/** The favourites' public facts in the board's shape, by show (only the favourites' own rows). */
function boardsOf(bundle: HomeBoardBundle): Map<string, BoardRow[]> {
  const pledges = buildNominationPledgeTotals(bundle.pledgeTotals);
  const boosts = buildNominationBoostTotals(bundle.boostRows);
  const boards = new Map<string, BoardRow[]>();
  for (const r of bundle.facts) {
    const pledged = pledges.totalsFor(r.podcast.id, r.nominee.id);
    const boosted = boosts.totalsFor(r.podcast.id, r.nominee.id);
    const rows = boards.get(r.podcast.id) ?? [];
    rows.push({
      nominee_profile_id: r.nominee.id,
      votes_count: r.votes,
      votes_count_period: r.recentVotes,
      ...(pledged ? { pledge_total_cents: pledged.totalAmountCents } : {}),
      ...(boosted ? { boost_total_cents: boosted.totalAmountCents } : {}),
    });
    boards.set(r.podcast.id, rows);
  }
  return boards;
}

/** The fan's completed boosts: which campaigns, and the first time they backed each. */
function boostsOf(bundle: HomeBoardBundle) {
  const ids = new Set<string>();
  const dates = new Map<string, string>();
  for (const b of bundle.boosts) {
    if (!b.podcast_id || !b.nominee_profile_id) continue;
    const id = `${b.podcast_id}:${b.nominee_profile_id}`;
    ids.add(id);
    if (b.paid_at) {
      const seen = dates.get(id);
      if (!seen || b.paid_at < seen) dates.set(id, b.paid_at);
    }
  }
  return { ids, dates };
}

/** The board model from the board bundle (pure; `boardModel` is its per-request entry). */
export function toBoardModel(bundle: HomeBoardBundle): BoardModel {
  const favorites = bundle.favorites as unknown as FavoriteInput[];
  const activity: ActivityInput[] = bundle.activity.rows.map((row) => ({ ...toUserActivity(row), created_at: row.createdAt }));
  const complete = bundle.activity.rows.length >= bundle.activity.total;
  // A board whose read failed carries no votes: the steps fall back to the feed, as before.
  const votes = bundle.votes ? { voted: new Set(bundle.votes.voted), counts: new Map(Object.entries(bundle.votes.counts ?? {})) } : null;
  const boosts = boostsOf(bundle);
  const all = buildCampaigns(
    favorites,
    boardsOf(bundle),
    stepsByCampaign(activity),
    complete,
    votes?.voted ?? null,
    boosts.ids,
    stepDatesByCampaign(activity),
    boosts.dates,
    null,
    votes?.counts ?? null,
  );
  const campaigns = engagedCampaigns(all, votes !== null);
  const cards: Record<string, NominationActivity[]> = {};
  for (const c of campaigns) {
    const key = c.podcastId ? nominationActivityKey({ podcastId: c.podcastId, nomineeProfileId: c.nomineeProfileId ?? null, xHandle: c.nomineeXHandle ?? null }) : null;
    if (key) cards[key] = bundle.tickers[key] ?? [];
  }
  return {
    firstName: bundle.account?.first_name || "there",
    campaigns,
    episodes: toWatchEpisodes(bundle.watchlist),
    empty: campaigns.length === 0,
    activity: cards,
    pledges: bundle.pledges ? bundle.pledges.map(toPledgeInput) : null,
  };
}

/** A pledge as the board folds it in (`withPledges`): only the fields the island reads cross to the browser. */
function toPledgeInput(p: NonNullable<HomeBoardBundle["pledges"]>[number]): PledgeInput {
  return {
    podcast_id: p.podcast_id,
    nominee_profile_id: p.nominee_profile_id ?? null,
    status: p.status,
    conditional_status: p.conditional_status,
    created_at: p.created_at,
    total_amount_cents: p.total_amount_cents,
  };
}

export const boardModel = cache(
  async (profileId: string, email: string | null, backer: string | null): Promise<BoardModel> => toBoardModel(await loadBoardBundle(profileId, email, backer)),
);

/** "Updates on your campaigns": the site's newest activity on the fan's campaigns. */
export const boardUpdates = cache(async (profileId: string, email: string | null, backer: string | null): Promise<UpdateRow[]> => {
  const [model, rows] = await Promise.all([boardModel(profileId, email, backer), loadUpdates()]);
  return updatesForCampaigns(rows, model.campaigns, Date.now());
});

export interface SuggestionsModel {
  suggestions: Suggestion[];
  /** Each suggestion card's ticker lines, by `nominationActivityKey`. */
  activity: Record<string, NominationActivity[]>;
  /** Each suggestion's pledge offer by its id (its Vote links the step the flow opens), read in the statement that named it. */
  offers: Record<string, boolean>;
}

/** Whether the personal part falls short, so the trending deck tops it up. */
export const needsTrending = (personalized: readonly RankedNomination[]) => personalized.length < HOME_SUGGESTIONS;

/**
 * "Suggested for you" (pure): the personal part topped up from the trending deck, minus what the fan
 * already backs (`toSuggestions`), each card with its ticker lines and pledge offer from whichever read named it.
 */
export function toSuggestionsModel(campaigns: Campaign[], bundle: HomeSuggestionsBundle, trending: TrendingDeck): SuggestionsModel {
  const suggestions = toSuggestions(recommendedDeck(bundle.personalized, trending.deck, HOME_SUGGESTIONS), campaigns);
  const activity: Record<string, NominationActivity[]> = {};
  const offers: Record<string, boolean> = {};
  for (const s of suggestions) {
    const key = s.podcastId ? nominationActivityKey({ podcastId: s.podcastId, nomineeProfileId: s.nomineeProfileId ?? null, xHandle: s.nomineeXHandle ?? null }) : null;
    if (key) activity[key] = bundle.tickers[key] ?? trending.tickers[key] ?? [];
    const pair = s.podcastId && s.nomineeProfileId ? `${s.podcastId}:${s.nomineeProfileId}` : null;
    offers[s.id] = pair ? offerFromInput(bundle.offers[pair] ?? trending.offers[pair]) : false;
  }
  return { suggestions, activity, offers };
}

/**
 * "Suggested for you" for the request: the board model, the suggestions bundle and, only when the bundle
 * falls short, the trending deck (started in wave 2 for every fan, `startHomeReads`; used only here).
 */
export const suggestionsModel = cache(async (profileId: string, email: string | null, backer: string | null): Promise<SuggestionsModel> => {
  const topUp = loadSuggestionsBundle(profileId).then((bundle) => (needsTrending(bundle.personalized) ? loadTrending() : NO_TRENDING));
  const [model, bundle, trending] = await Promise.all([boardModel(profileId, email, backer), loadSuggestionsBundle(profileId), topUp]);
  return toSuggestionsModel(model.campaigns, bundle, trending);
});

const NO_TRENDING: TrendingDeck = { deck: [], tickers: {}, offers: {} };
