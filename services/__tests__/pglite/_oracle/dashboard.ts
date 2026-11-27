// FROZEN 2026-10-21: the /home dashboard's reads as `app/(app)/home/_components/dashboard/loaders.ts`
// `loadDashboard` ran them on develop c5fd003dc, for the byte-parity tests of the page's new data path.
// The same service runners in the same order, the same derivations (`lib/fanDataLogic`,
// `lib/dashboardModel`), on a `db` handed in: no `"use cache"`, no `callService`, no degrade (a failed
// read throws here), and the clock is `asOf` (`cardActivityAsOf`, and the `now` of the updates' times).
// Do not edit to follow the page: it is what the page returned before.
import type { Db } from "@/db/client";
import { listNominationFavorites } from "@/services/favorites";
import { listFanActivity, listHottestNominations, listSiteActivity, type RankedNomination } from "@/services/discovery";
// The two runners later rewritten (per-card tickers, the recommendation rule in SQL), pinned to their frozen copies (2026-10-22).
import { listNominationActivity } from "./feeds";
import { listRecommendedNominations } from "./homeRunners";
import { listPodcastNominations } from "@/services/nominations";
import { listViewerVotes } from "@/services/votes";
import { fetchNominationBoostTotals, fetchNominationPledgeTotals } from "@/services/pledges/totals";
import { listPaidBoosts } from "@/services/boosts";
import { listWatchlist } from "@/services/episodes";
import { getViewerAccount } from "@/services/profiles";
import { toDeckNomination, type HottestNomination } from "@/app/_shared/lib/deckNomination";
import { recommendedDeck } from "@/app/_shared/lib/recommendedDeck";
import { nominationActivityKey, type NominationActivity } from "@/lib/nomination/activityTypes";
import { toGlobalActivity, toUserActivity } from "@/lib/activity/rows";
import type { GlobalActivity } from "@/lib/activity/types";
import type { ServerIdentity } from "@/utils/serverIdentity";
import {
  buildCampaigns,
  stepDatesByCampaign,
  stepsByCampaign,
  timeAgo,
  type ActivityInput,
  type BoardRow,
  type FavoriteInput,
} from "@/app/(app)/home/_components/dashboard/lib/fanDataLogic";
import { activityTargets, engagedCampaigns, toSuggestions, toWatchEpisodes } from "@/app/(app)/home/_components/dashboard/lib/dashboardModel";
import type { Campaign, Suggestion, UpdateRow, WatchEpisode } from "@/app/(app)/home/_components/dashboard/lib/types";

/** The loader's result, as it was. */
export interface DashboardData {
  firstName: string;
  campaigns: Campaign[];
  updates: UpdateRow[];
  episodes: WatchEpisode[];
  suggestions: Suggestion[];
  cardActivity: Record<string, NominationActivity[]>;
  cardActivityAsOf?: string;
  isDemo: boolean;
}

/** The fan's own activity rows the board reads (the five pages of ten it always read). */
const ACTIVITY_ROWS = 50;

/** One show's board with this week's votes, and its money (`loadBoard`). */
async function board(db: Db, podcastId: string): Promise<BoardRow[]> {
  const [list, pledges, boosts] = await Promise.all([
    listPodcastNominations(db, { podcastId, recentDays: 7, limit: 100 }),
    fetchNominationPledgeTotals(db, { podcastIds: [podcastId] }),
    fetchNominationBoostTotals(db, { podcastIds: [podcastId] }),
  ]);
  return list.rows.map((r): BoardRow => {
    const pledged = pledges.totalsFor(podcastId, r.nominee.id);
    const boosted = boosts.totalsFor(podcastId, r.nominee.id);
    return {
      nominee_profile_id: r.nominee.id,
      votes_count: r.votes,
      votes_count_period: r.recentVotes,
      ...(pledged ? { pledge_total_cents: pledged.totalAmountCents } : {}),
      ...(boosted ? { boost_total_cents: boosted.totalAmountCents } : {}),
    };
  });
}

export async function oracleDashboard(db: Db, identity: ServerIdentity, asOf: string): Promise<DashboardData> {
  // ── wave 1 ────────────────────────────────────────────────────────
  const profileRead = getViewerAccount(db, { profileId: identity.profile_id });
  const favoritesRead = listNominationFavorites(db, { profileId: identity.profile_id, limit: 50 }).then((data) => data as unknown as FavoriteInput[]);
  const updatesRead = listSiteActivity(db, { limit: 100 }).then((page) => page.rows.map(toGlobalActivity));
  const activityRead = listFanActivity(db, { profileId: identity.profile_id, page: 1, perPage: ACTIVITY_ROWS }).then((data) => ({
    rows: data.rows.map((row): ActivityInput => ({ ...toUserActivity(row), created_at: row.createdAt })),
    complete: data.rows.length >= data.total,
  }));

  const favorites = await favoritesRead;
  const podcastIds = Array.from(new Set(favorites.map((f) => f.podcast_id)));
  const voteTargets = favorites
    .filter((f) => f.podcast_id && f.nominee_profile_id)
    .map((f) => ({ podcast_id: f.podcast_id, nominee_profile_id: f.nominee_profile_id }));

  // ── wave 2 ────────────────────────────────────────────────────────
  const boardsRead = Promise.all(podcastIds.map(async (id) => [id, await board(db, id)] as const)).then(
    (pairs) => new Map<string, BoardRow[]>(pairs.map(([id, rows]) => [id, [...rows]])),
  );

  const votesRead = voteTargets.length
    ? listViewerVotes(db, {
        viewer: { profileId: identity.profile_id, email: identity.email },
        pairs: voteTargets.map((t) => ({ podcastId: t.podcast_id, nomineeProfileId: t.nominee_profile_id })),
        withCounts: true,
      }).then((data) => ({ voted: new Set(data.voted), counts: new Map(Object.entries(data.counts ?? {})) }))
    : Promise.resolve(null);

  const boostsRead = listPaidBoosts(db, { profileId: identity.profile_id }).then((boosts) => {
    const ids = new Set<string>();
    const dates = new Map<string, string>();
    for (const b of boosts) {
      if (!b.podcast_id || !b.nominee_profile_id) continue;
      const id = `${b.podcast_id}:${b.nominee_profile_id}`;
      ids.add(id);
      if (b.paid_at) {
        const seen = dates.get(id);
        if (!seen || b.paid_at < seen) dates.set(id, b.paid_at);
      }
    }
    return { ids, dates };
  });

  const watchlistRead = listWatchlist(db, { profileId: identity.profile_id }).then((r) => r.items);

  const deckRead = (async () => {
    const personalized: RankedNomination[] = podcastIds.length
      ? await listRecommendedNominations(db, { podcastIds: podcastIds.slice(0, 6), xHandles: [], limit: 8 })
      : [];
    const trending: HottestNomination[] =
      personalized.length < 8 ? (await listHottestNominations(db, { recentDays: 30, limit: 25 })).map(toDeckNomination) : [];
    return recommendedDeck(personalized, trending, 8);
  })();

  const [profile, activity, updatesRows, boards, votes, boosts, watchlist, deck] = await Promise.all([
    profileRead,
    activityRead,
    updatesRead,
    boardsRead,
    votesRead,
    boostsRead,
    watchlistRead,
    deckRead,
  ]);

  const all = buildCampaigns(
    favorites,
    boards,
    stepsByCampaign(activity.rows),
    activity.complete,
    votes?.voted ?? null,
    boosts.ids,
    stepDatesByCampaign(activity.rows),
    boosts.dates,
    null,
    votes?.counts ?? null,
  );
  const campaigns = engagedCampaigns(all, votes !== null);
  const suggestions = toSuggestions(deck, campaigns);

  // ── wave 3: one activity read for every card ─────────────────────
  const targets = activityTargets(campaigns, suggestions);
  const buckets = targets.length ? await listNominationActivity(db, { requests: targets }) : new Map<string, NominationActivity[]>();
  const cardActivity: Record<string, NominationActivity[]> = {};
  for (const t of targets) {
    const key = nominationActivityKey(t);
    if (key) cardActivity[key] = buckets.get(key) ?? [];
  }

  return {
    firstName: profile?.first_name || "there",
    campaigns,
    updates: updatesForCampaigns(updatesRows, campaigns, Date.parse(asOf)),
    episodes: toWatchEpisodes(watchlist),
    suggestions,
    cardActivity,
    cardActivityAsOf: asOf,
    isDemo: campaigns.length === 0,
  };
}

// ── Frozen with the oracle (perf/home-data-path keys the page's updates by profile id) ──

const UPDATE_KIND: Record<string, UpdateRow["kind"]> = { vote: "vote", topic: "topic", question: "topic" };
const UPDATE_VERB: Record<string, string> = { vote: "voted for this nomination", topic: "suggested a topic", question: "asked a question" };

/** `updatesForCampaigns` as it was: a row matched by its show's slug and its nominee's X handle against the href's segments. */
function updatesForCampaigns(rows: GlobalActivity[], campaigns: Campaign[], now: number, limit = 8): UpdateRow[] {
  const byKey = new Map<string, Campaign>();
  for (const campaign of campaigns) {
    const slug = campaign.href.split("/")[2];
    const segment = campaign.href.split("/")[4];
    if (slug && segment) byKey.set(`${slug.toLowerCase()}|${segment.toLowerCase()}`, campaign);
  }
  const out: UpdateRow[] = [];
  for (const row of rows) {
    if (!row.podcast_slug || !row.target_handle) continue;
    const campaign = byKey.get(`${row.podcast_slug.toLowerCase()}|${row.target_handle.replace(/^@/, "").toLowerCase()}`);
    if (!campaign) continue;
    out.push({ id: row.id, kind: UPDATE_KIND[row.type], actorName: row.actor.name || null, text: UPDATE_VERB[row.type], campaignId: campaign.id, timeAgo: timeAgo(row.created_at, now) });
    if (out.length >= limit) break;
  }
  return out;
}
