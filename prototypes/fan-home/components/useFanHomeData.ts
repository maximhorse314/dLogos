"use client";

/**
 * The page's one data source.
 *
 * Everything here reads endpoints that already ship — no new API route, no new
 * RPC, no migration. What each surface is backed by:
 *
 *   campaigns    /api/v2/nominations/favorites/[userId]   (a vote auto-favorites,
 *                                                          so this IS "what I back")
 *   vote counts  /api/v2/batch-vote-status?include_counts  (the SAME call that
 *                                                          answers "did I vote",
 *                                                          about exactly these
 *                                                          pairs, so a nominee
 *                                                          outside a show's top
 *                                                          100 still has a count)
 *   money + week /api/v2/podcasts/[id]/nominations        (one call per distinct
 *                                                          podcast; the only
 *                                                          source of the pledged/
 *                                                          boosted figures and the
 *                                                          7-day delta)
 *   checklist    /api/v2/profiles/[username]/activity     (the fan's own history)
 *   updates      /api/v2/activity                         (global feed, filtered
 *                                                          to the fan's campaigns)
 *   episodes     /api/v2/episodes/my-watchlist
 *   suggestions  /api/v2/nominations/recommended          (personalised off the
 *                                                          fan's own campaigns)
 *
 * Signed out, or signed in with nothing backed yet, the page falls back to the
 * seeded demo set and says so — `isDemo` is surfaced, never hidden, so nobody
 * mistakes the sample for their own account.
 */
import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import { useNominationFavoritesQuery } from "@/hooks/queries/useNominationFavoritesQuery";
import { useMyWatchlist } from "@/hooks/queries/useEpisodeSaves";
import { useRecommendedNominations } from "@/hooks/queries/useRecommendedNominations";
import { useUserPledges } from "@/hooks/usePledges";
import { pledgeContractStands, pledgeStateLabel } from "@/lib/pledging/pledgeStands";
import { fanHomeKeys } from "@/lib/queryKeys";
import { imageUrlOr } from "@/lib/images/renderable";
import { CAMPAIGNS, DELIVERED, PERSONA, SUGGESTIONS, UPDATES, WATCH_EPISODES } from "./data";
import {
  buildCampaigns,
  stepsByCampaign,
  stepDatesByCampaign,
  updatesForCampaigns,
  type ActivityInput,
  type BoardRow,
  type FavoriteInput,
  type GlobalActivityInput,
} from "./fanDataLogic";
import { isBackedRecommendation, suggestionVotesLabel } from "./fanLogic";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import { nominationActivityKey } from "@/lib/nomination/activityTypes";
import type { Campaign, DeliveredEpisode, Suggestion, UpdateRow, WatchEpisode } from "./types";

/** Pages of the fan's activity to read. 10 rows per page is the RPC's own
 *  fixed size, so this is 5 pages = the 50 most recent actions. Beyond that a
 *  campaign's steps are reported unknown rather than guessed. */
const ACTIVITY_PAGES = 5;
/** The RPC's own fixed page size; used to decide how many pages exist. */
const ACTIVITY_PAGE_SIZE = 10;
/** The batch-vote-status route's own cap (`.max(50)` on its zod schema). */
const VOTE_BATCH_SIZE = 50;
/** The activity route's cap, same shape and the same reason. */
const ACTIVITY_BATCH_SIZE = 50;

/** One row of GET /api/v2/nomination-boosts/mine. */
interface MyBoostInput {
  podcast_id: string;
  nominee_profile_id: string | null;
  x_handle: string | null;
  amount_cents: number;
  paid_at: string | null;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || `Request failed: ${url}`);
  }
  return json.data as T;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" } });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || `Request failed: ${url}`);
  }
  return json.data as T;
}

export interface FanHomeData {
  isLoading: boolean;
  /** True when the page is showing the seeded sample instead of real data. */
  isDemo: boolean;
  firstName: string;
  campaigns: Campaign[];
  updates: UpdateRow[];
  episodes: WatchEpisode[];
  suggestions: Suggestion[];
  /**
   * Live activity behind the board + suggestion cards, keyed
   * `<podcastId>:<nomineeProfileId|handle>` (nominationActivityKey), plus the
   * instant it was read. Ages render against THAT, never the wall clock.
   */
  cardActivity: Record<string, NominationActivity[]>;
  cardActivityAsOf?: string;
  /** Questions the fan has filed. Only shown for the demo persona: the topics
   *  API has no per-creator filter, so a real figure is not readable today. */
  questionsFiled: number | null;
  /** The "it happened" card. Always null for a real account: no nomination has
   *  become an episode through dLogos yet, and no route maps one to the other. */
  delivered: DeliveredEpisode | null;
  /**
   * The fan's own money behind these conversations, in cents, across STANDING
   * pledges only. `null` while the pledge read has not answered — distinct from 0,
   * which is a real "nothing pledged".
   */
  pledgedCents: number | null;
}

export function useFanHomeData(): FanHomeData {
  const { userInfo, userSignedIn } = useAuthState();
  const username = userInfo?.username ?? null;

  const { favorites, isLoading: favoritesLoading } = useNominationFavoritesQuery();

  // One board per DISTINCT podcast, not per campaign: a fan backing four
  // guests on the same show costs one request, and the board is keyed by
  // nominee_profile_id so X-less nominees resolve like anyone else.
  //
  // It is no longer where the VOTE COUNT comes from — it is a show's top 100,
  // so it silently had nothing to say about a nominee below that line. It stays
  // because it is the only read that carries the money figures and the 7-day
  // delta, neither of which the batch answers.
  const podcastIds = useMemo(
    () => Array.from(new Set((favorites as FavoriteInput[]).map((f) => f.podcast_id))),
    [favorites],
  );

  const boardQueries = useQueries({
    queries: podcastIds.map((id) => ({
      queryKey: fanHomeKeys.podcastNominations(id),
      queryFn: () =>
        getJson<{ nominations: BoardRow[] }>(
          `/api/v2/podcasts/${id}/nominations?limit=100&days=7&include_signatures=false`,
        ),
      staleTime: 60_000,
    })),
  });

  const boards = useMemo(() => {
    const map = new Map<string, BoardRow[]>();
    podcastIds.forEach((id, i) => {
      const rows = boardQueries[i]?.data?.nominations;
      if (rows) map.set(id, rows);
    });
    return map;
  }, [podcastIds, boardQueries]);

  const activity = useQuery({
    queryKey: fanHomeKeys.myActivity(username ?? ""),
    enabled: Boolean(username),
    staleTime: 60_000,
    queryFn: async () => {
      // Page 1 first, because its total_count says how many more are worth
      // asking for; the rest go in PARALLEL. Sequentially this was five
      // round-trips the fan waited through with the page held back.
      const page = (n: number) =>
        getJson<{ unified_activity_feed: ActivityInput[]; total_count: number }>(
          `/api/v2/profiles/${encodeURIComponent(username as string)}/activity?page=${n}`,
        );
      const first = await page(1);
      const total = first.total_count ?? 0;
      const rows: ActivityInput[] = [...(first.unified_activity_feed ?? [])];
      const more = Math.min(ACTIVITY_PAGES, Math.ceil(total / ACTIVITY_PAGE_SIZE)) - 1;
      if (more > 0) {
        const rest = await Promise.all(
          Array.from({ length: more }, (_, i) => page(i + 2)),
        );
        for (const r of rest) rows.push(...(r.unified_activity_feed ?? []));
      }
      // Complete only when we actually reached the end of the feed. Anything
      // less and an absent step means "not seen", not "not done".
      return { rows, complete: rows.length >= total };
    },
  });

  // THE TWO AUTHORITATIVE READS. Everything else about a fan's history comes
  // from a feed that pages at 10 rows, which is why a fan with 50 favourites
  // saw "Cast your vote" on nominations they had plainly voted for. These two
  // answer for the whole board.
  const email = userInfo?.email ?? null;

  const voteTargets = useMemo(
    () =>
      (favorites as FavoriteInput[])
        .filter((f) => f.podcast_id && f.nominee_profile_id)
        .map((f) => ({
          podcast_id: f.podcast_id,
          // profile-id keyed, so an X-less nominee resolves like anyone else.
          nominee_profile_id: f.nominee_profile_id,
        })),
    [favorites],
  );

  const votes = useQuery({
    // The id list is part of the key: adding a favourite must not serve a
    // cached answer computed before it existed.
    queryKey: fanHomeKeys.myVotes(
      email ?? "",
      voteTargets.map((t) => `${t.podcast_id}:${t.nominee_profile_id}`).sort().join(","),
    ),
    enabled: Boolean(email) && voteTargets.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      // The endpoint caps at 50 nominations per request, so chunk. Chunks are
      // independent, so they go in parallel.
      const chunks: (typeof voteTargets)[] = [];
      for (let i = 0; i < voteTargets.length; i += VOTE_BATCH_SIZE) {
        chunks.push(voteTargets.slice(i, i + VOTE_BATCH_SIZE));
      }
      const results = await Promise.all(
        chunks.map((nominations) =>
          postJson<{
            statuses: Record<string, boolean>;
            signatures_count?: Record<string, number>;
          }>("/api/v2/batch-vote-status", {
            email,
            nominations,
            // THE COUNT COMES BACK WITH THE VOTE, from one call about exactly
            // these pairs. The per-podcast board is a show's top 100, so a
            // nominee below that line had no count at all and the card could
            // state nothing about the demand it exists to show.
            include_counts: true,
          }),
        ),
      );
      const voted = new Set<string>();
      const counts = new Map<string, number>();
      for (const chunk of chunks) {
        for (const t of chunk) {
          const id = `${t.podcast_id}:${t.nominee_profile_id}`;
          // The route keys its reply by whichever identifier it resolved, so
          // find the key rather than reconstructing its format — and read BOTH
          // maps off that one key, so a count can never be attributed to the
          // wrong pair.
          for (const r of results) {
            const key = Object.keys(r.statuses).find(
              (k) => k.startsWith(`${t.podcast_id}:`) && k.includes(t.nominee_profile_id),
            );
            if (!key) continue;
            if (r.statuses[key]) voted.add(id);
            const count = r.signatures_count?.[key];
            // A key the route omitted is a count it could not read. Left OUT of
            // the map, so the card shimmers rather than claiming a zero.
            if (typeof count === "number") counts.set(id, count);
          }
        }
      }
      return { voted, counts };
    },
  });

  const boosts = useQuery({
    queryKey: fanHomeKeys.myBoosts(email ?? ""),
    enabled: userSignedIn,
    staleTime: 60_000,
    queryFn: async () => {
      const data = await getJson<{ boosts: MyBoostInput[] }>("/api/v2/nomination-boosts/mine");
      const set = new Set<string>();
      // Earliest paid_at per campaign: the first time they backed it is the
      // date that means something, and the route returns newest-first.
      const dates = new Map<string, string>();
      for (const b of data.boosts ?? []) {
        if (!b.podcast_id || !b.nominee_profile_id) continue;
        const id = `${b.podcast_id}:${b.nominee_profile_id}`;
        set.add(id);
        if (b.paid_at) {
          const seen = dates.get(id);
          if (!seen || b.paid_at < seen) dates.set(id, b.paid_at);
        }
      }
      return { ids: set, dates, count: (data.boosts ?? []).length };
    },
  });

  const updatesQuery = useQuery({
    queryKey: fanHomeKeys.campaignUpdates(),
    enabled: userSignedIn,
    staleTime: 60_000,
    queryFn: () => getJson<{ activities: GlobalActivityInput[] }>("/api/v2/activity?limit=100"),
  });

  const watchlist = useMyWatchlist(userSignedIn);

  /**
   * The fan's own pledges (P6a U7, S6). REUSED, not a new route: P6-R4 says so,
   * `useUserPledges` already returns the caller's whole history keyed by
   * `pledgeKeys.mine(token)`, and pledge counts are small enough that no batch
   * endpoint is warranted. It also keeps `pages/**` free of another route file,
   * which is g148's surface.
   *
   * Keyed `<podcast_id>:<nominee_profile_id>` to match every other campaign read.
   * A podcast-level ("general") pledge has no nominee and therefore belongs to no
   * campaign card, so it is skipped rather than attributed to one.
   *
   * WHEN A FAN HAS MORE THAN ONE PLEDGE ON A NOMINATION -- possible across
   * terminal rows, since P5-R3's slot rule only bars a second STANDING one -- the
   * standing pledge wins, and among terminal rows the newest. So a fan who
   * revoked and pledged again reads as pledged, and a fan who only revoked reads
   * "Revoked" from their most recent attempt.
   */
  const { pledges, isLoading: pledgesLoading } = useUserPledges();
  const pledgeByCampaign = useMemo(() => {
    const map = new Map<string, { stands: boolean; state: string | null; at?: string | null; amountCents?: number | null }>();
    for (const p of pledges ?? []) {
      if (!p.podcast_id || !p.nominee_profile_id) continue;
      const id = `${p.podcast_id}:${p.nominee_profile_id}`;
      const stands = pledgeContractStands(p);
      const entry = {
        stands,
        state: pledgeStateLabel(p.status, p.conditional_status),
        at: p.created_at ?? null,
        // From the same contract as the state, so the drill-down can never pair an
        // amount with a different pledge's label.
        amountCents: p.total_amount_cents ?? null,
      };
      const seen = map.get(id);
      if (!seen) {
        map.set(id, entry);
        continue;
      }
      if (stands && !seen.stands) map.set(id, entry);
      else if (stands === seen.stands && (entry.at ?? "") > (seen.at ?? "")) map.set(id, entry);
    }
    return map;
  }, [pledges]);

  /**
   * WHAT THE FAN HAS PLEDGED, IN MONEY (Ankit, 2026-08-13).
   *
   * The rail's Pledges cell counted campaigns, which is the one cell where a count
   * says the least: a fan wants to see what they put behind these conversations, and
   * "2" is not that.
   *
   * STANDING PLEDGES ONLY, the same `pledgeContractStands` the checklist step and the
   * count already use — so the figure falls when a pledge is revoked or lapses, and it
   * can never include a pledge that is no longer live. It is summed from the pledge
   * CONTRACTS rather than from campaigns, because a campaign carries only whether a
   * pledge stands, never its amount.
   *
   * `null` while the read has not answered, so the cell can tell "nothing pledged"
   * apart from "not asked yet" instead of rendering a zero it has not earned.
   */
  const pledgedCents = useMemo(() => {
    if (!pledges) return null;
    let cents = 0;
    for (const p of pledges) {
      if (pledgeContractStands(p)) cents += p.total_amount_cents ?? 0;
    }
    return cents;
  }, [pledges]);

  const allCampaigns = useMemo(
    () =>
      buildCampaigns(
        favorites as FavoriteInput[],
        boards,
        stepsByCampaign(activity.data?.rows ?? []),
        activity.data?.complete ?? false,
        votes.data?.voted ?? null,
        boosts.data?.ids ?? null,
        stepDatesByCampaign(activity.data?.rows ?? []),
        boosts.data?.dates ?? null,
        pledgeByCampaign.size > 0 ? pledgeByCampaign : null,
        votes.data?.counts ?? null,
      ),
    [favorites, boards, activity.data, votes.data, boosts.data, pledgeByCampaign],
  );

  // "Your nominations" is what the fan ACTED on, not everything a star ever
  // touched (Ankit). A favourite is created by voting, but it can also be set
  // by hand, so the board would otherwise carry rows the fan never engaged
  // with. Filtering needs the authoritative answer: until the vote read lands
  // we show the full list rather than an empty board, because hiding real
  // campaigns is worse than briefly showing an extra one.
  const realCampaigns = useMemo(() => {
    if (!votes.data) return allCampaigns;
    const engaged = allCampaigns.filter(
      (c) => c.steps.voted || c.steps.commented || c.steps.topic || c.steps.shared || c.steps.boosted,
    );
    return engaged.length > 0 ? engaged : allCampaigns;
  }, [allCampaigns, votes.data]);

  const suggestionSource = useRecommendedNominations({
    podcastIds: podcastIds.slice(0, 6),
    xHandles: [],
    limit: 8,
    enabled: userSignedIn,
  });

  // FIRST LOAD ONLY, and the latch is the point: these flags are not monotonic
  // (a query that remounts or retries flips back to loading), so reading them
  // raw made the page render its body, then unmount it a beat later and sit on
  // "Loading your nominations." for good. Once anything has settled we have a
  // real answer, and a later refetch must never take the page back.
  const rawLoading =
    userSignedIn &&
    (favoritesLoading ||
      activity.isLoading ||
      votes.isLoading ||
      // INSIDE the latch, deliberately (g147): a query added outside it re-opens
      // exactly the bug the latch fixed -- these flags are not monotonic, so an
      // unlatched gate renders the body, unmounts it, and strands the page.
      pledgesLoading ||
      boardQueries.some((q) => q.isLoading));
  const [settledOnce, setSettledOnce] = useState(false);
  if (!rawLoading && !settledOnce) setSettledOnce(true);
  const isLoading = rawLoading && !settledOnce;

  // The sample stands in only when there is genuinely nothing of the fan's own
  // to show. It is never blended with real rows: a page that mixes the two
  // cannot tell the fan which of their campaigns are real.
  const isDemo = !userSignedIn || (!isLoading && realCampaigns.length === 0);

  const episodes = useMemo<WatchEpisode[]>(() => {
    const items = watchlist.data?.items ?? [];
    return items.map((item) => ({
      id: item.episode.id,
      title: item.episode.title,
      podcastName: item.episode.podcast?.name ?? "",
      imageUrl: item.episode.image_url ?? item.episode.podcast?.image_url ?? "",
      href: item.episode.podcast?.slug
        ? `/podcasts/${item.episode.podcast.slug}/episodes/${item.episode.slug}`
        : "/explore",
      // Runtime, takeaway counts and fact-check state are not on the watchlist
      // payload. They are shown only for rows that carry them, so these stay
      // at zero/false and the card omits those chips rather than inventing them.
      durationMin: 0,
      takeawaysCount: 0,
      factChecked: false,
      kind: "watchlist",
    }));
  }, [watchlist.data]);

  const suggestions = useMemo<Suggestion[]>(() => {
    return (suggestionSource.nominations ?? [])
      .filter((n) => !isBackedRecommendation(n, realCampaigns))
      .slice(0, 8)
      .map((n) => {
        const segment = n.nominee?.slug || n.x_handle?.replace(/^@/, "") || "";
        return {
          id: `${n.top_podcast_id}:${n.nominee_profile_id}`,
          // Carried so the card's share can name a real guest target rather
          // than degrading to generic content.
          podcastId: n.top_podcast_id,
          // Both carried so the card can build a real vote target and key its
          // activity; without the slug a vote has nothing to sign.
          podcastSlug: n.podcast?.slug ?? undefined,
          nomineeXHandle: n.x_handle ?? null,
          nomineeProfileId: n.nominee_profile_id ?? null,
          nomineeSlug: n.nominee?.slug ?? null,
          guestName:
            [n.nominee?.first_name, n.nominee?.last_name].filter(Boolean).join(" ") ||
            n.x_handle ||
            "This guest",
          guestImageUrl: n.nominee?.image_url ? imageUrlOr(n.nominee.image_url) : "",
          podcastName: n.podcast?.name ?? "",
          podcastImageUrl: n.podcast?.image_url ? imageUrlOr(n.podcast.image_url) : "",
          votes: n.votes_count ?? 0,
          reason: suggestionVotesLabel(n.votes_count ?? 0),
          href: n.podcast?.slug && segment ? `/podcasts/${n.podcast.slug}/guests/${segment}` : "/explore",
        };
      });
  }, [suggestionSource.nominations, realCampaigns]);

  /**
   * ONE batched read for every card on the page.
   *
   * The SSR surfaces (/, /explore, /speakers) get this from their loaders; this
   * page is client-fetched, so it goes through the route — and it goes through a
   * BATCHED route because a fan backing 50 nominations would otherwise make 50
   * requests to paint one board.
   *
   * Deliberately NOT inside the `isLoading` latch: the page is fully usable
   * before it lands (the cards reserve the ticker's line and fill it in), and
   * holding the whole board back for a decoration would be the wrong trade.
   */
  const activityTargets = useMemo(() => {
    const seen = new Set<string>();
    const targets: { podcast_id: string; nominee_profile_id?: string; x_handle?: string }[] = [];
    const add = (podcastId?: string, profileId?: string | null, handle?: string | null) => {
      if (!podcastId) return;
      const key = nominationActivityKey({
        podcastId,
        nomineeProfileId: profileId ?? null,
        xHandle: handle ?? null,
      });
      if (!key || seen.has(key)) return;
      seen.add(key);
      targets.push({
        podcast_id: podcastId,
        ...(profileId ? { nominee_profile_id: profileId } : {}),
        ...(!profileId && handle ? { x_handle: handle } : {}),
      });
    };
    for (const campaign of realCampaigns) {
      add(campaign.podcastId, campaign.nomineeProfileId, campaign.nomineeXHandle);
    }
    for (const suggestion of suggestions) {
      add(suggestion.podcastId, suggestion.nomineeProfileId, suggestion.nomineeXHandle);
    }
    return targets;
  }, [realCampaigns, suggestions]);

  const cardActivity = useQuery({
    queryKey: fanHomeKeys.cardActivity(
      activityTargets
        .map((t) => `${t.podcast_id}:${t.nominee_profile_id ?? t.x_handle}`)
        .sort()
        .join(","),
    ),
    enabled: userSignedIn && activityTargets.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const chunks: (typeof activityTargets)[] = [];
      for (let i = 0; i < activityTargets.length; i += ACTIVITY_BATCH_SIZE) {
        chunks.push(activityTargets.slice(i, i + ACTIVITY_BATCH_SIZE));
      }
      const results = await Promise.all(
        chunks.map((nominations) =>
          postJson<{ asOf: string; activity: Record<string, NominationActivity[]> }>(
            "/api/v2/nominations/activity-batch",
            { nominations },
          ),
        ),
      );
      const activity: Record<string, NominationActivity[]> = {};
      for (const result of results) Object.assign(activity, result.activity ?? {});
      // One `asOf` for the whole board: two cards measuring "4d ago" against
      // two different instants is a difference a reader can see.
      return { activity, asOf: results[0]?.asOf };
    },
  });

  const updates = useMemo<UpdateRow[]>(
    // Measured against when the activity was read, not the clock at render (render stays pure).
    () => updatesForCampaigns(updatesQuery.data?.activities ?? [], realCampaigns, updatesQuery.dataUpdatedAt),
    [updatesQuery.data, updatesQuery.dataUpdatedAt, realCampaigns],
  );

  if (isDemo) {
    return {
      isLoading: Boolean(isLoading),
      isDemo: true,
      firstName: userInfo?.first_name || PERSONA.firstName,
      campaigns: CAMPAIGNS,
      updates: UPDATES,
      episodes: WATCH_EPISODES,
      suggestions: SUGGESTIONS,
      questionsFiled: PERSONA.questionsFiled,
      delivered: DELIVERED,
      // The seeded sample carries no activity: inventing a pulse for people who
      // never acted is the fabricated-metric class this page avoids elsewhere.
      cardActivity: {},
      cardActivityAsOf: undefined,
      // Same rule as the activity above: the sample persona has no money behind
      // anything, and inventing a figure for a person who never pledged is the
      // fabricated-metric class. Null, so the cell keeps its placeholder.
      pledgedCents: null,
    };
  }

  return {
    isLoading: Boolean(isLoading),
    isDemo: false,
    firstName: userInfo?.first_name || "there",
    campaigns: realCampaigns,
    updates,
    episodes,
    suggestions,
    questionsFiled: null,
    delivered: null,
    cardActivity: cardActivity.data?.activity ?? {},
    cardActivityAsOf: cardActivity.data?.asOf,
    pledgedCents,
  };
}
