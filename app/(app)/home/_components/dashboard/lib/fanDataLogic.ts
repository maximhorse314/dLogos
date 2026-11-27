/**
 * Turning the app's existing per-user endpoints into this page's view model.
 *
 * THE APP ROUTER COPY of `prototypes/fan-home/components/fanDataLogic.ts`
 * (app-router-migration.md §2c), plus the pledge overlay the Pages hook did
 * inline (`withPledges`, at the end), because here campaigns are built on the
 * server and the pledges — which need the browser's verified Supabase session —
 * arrive on the client.
 *
 * Pure: no React, no fetching, no DOM — so every matching rule below is unit
 * testable without a browser or a signed-in session. `../loaders.ts` does the
 * server I/O and calls into here; the island applies `withPledges`.
 *
 * The page needs four facts per campaign (voted / commented / topic / shared),
 * and no single endpoint answers them. Rather than adding one, this derives
 * them from the fan's OWN activity feed
 * (`/api/v2/profiles/[username]/activity` → `get_user_activity_feed`), which
 * already records every one of those actions with the podcast and nominee
 * attached. Vote counts come from each podcast's nomination board
 * (`/api/v2/podcasts/[id]/nominations`), which is keyed by
 * `nominee_profile_id` and therefore works for X-less nominees too.
 */
import {
  USER_ACTIVITY_TYPE_NOMINATION_SHARE,
  USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
  USER_ACTIVITY_TYPE_TOPIC_COMMENT,
  USER_ACTIVITY_TYPE_TOPIC_CREATION,
} from "@/constants";
import { pledgeContractStands, pledgeStateLabel } from "@/lib/pledging/pledgeStands";
import type { Campaign, ChecklistStepId, UpdateRow } from "./types";

/* ── Shapes we consume ───────────────────────────────────────────── */

/** The subset of a favorites row this page reads. */
export interface FavoriteInput {
  podcast_id: string;
  nominee_profile_id: string;
  podcast?: { name: string | null; slug: string | null; image_url: string | null } | null;
  nominee?: {
    first_name?: string | null;
    last_name?: string | null;
    username?: string | null;
    slug?: string | null;
    x_handle?: string | null;
    image_url?: string | null;
  } | null;
}

/** The subset of a podcast nomination-board row this page reads. */
export interface BoardRow {
  nominee_profile_id: string | null;
  votes_count: number;
  votes_count_period?: number;
  /**
   * The nomination's public money position. The board route already returns
   * both figures ABSENT at zero, so the dashboard reads the same numbers every
   * other card surface does instead of a second source that could disagree.
   */
  pledge_total_cents?: number;
  boost_total_cents?: number;
}

/** The subset of a fan activity row this page reads. */
export interface ActivityInput {
  activity_type: string;
  created_at?: string | null;
  podcast_slug?: string | null;
  nominee?: { username?: string | null; x_handle?: string | null } | null;
}

/**
 * The subset of a global activity row this page reads: who did what on which nomination, the
 * nomination by its show's id and its nominee's profile id (people are keyed by profile id, never by
 * an X handle).
 */
export interface GlobalActivityInput {
  id: string;
  type: "vote" | "topic" | "question";
  actor: { name: string };
  podcast_id: string | null;
  nominee_profile_id: string | null;
  created_at: string;
}

/* ── Identity ────────────────────────────────────────────────────── */

/**
 * A nominee's key for cross-endpoint matching. The activity feed identifies a
 * nominee by `username` / `x_handle` only (it has no profile id), so those are
 * the only fields both sides can agree on. Handles are compared bare and
 * lowercased because the feed and the favorites row disagree about the `@`.
 */
export function nomineeKey(
  nominee: { username?: string | null; x_handle?: string | null } | null | undefined,
): string | null {
  const handle = nominee?.x_handle?.replace(/^@/, "").toLowerCase();
  if (handle) return `h:${handle}`;
  const username = nominee?.username?.toLowerCase();
  if (username) return `u:${username}`;
  return null;
}

/** Campaign identity: the podcast it is on plus the nominee. */
export function campaignKey(podcastSlug: string | null | undefined, nominee: string | null): string | null {
  if (!podcastSlug || !nominee) return null;
  return `${podcastSlug.toLowerCase()}|${nominee}`;
}

/* ── Checklist ───────────────────────────────────────────────────── */

const STEP_FOR_ACTIVITY: Record<string, ChecklistStepId> = {
  [USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE]: "voted",
  [USER_ACTIVITY_TYPE_TOPIC_COMMENT]: "commented",
  [USER_ACTIVITY_TYPE_TOPIC_CREATION]: "topic",
  [USER_ACTIVITY_TYPE_NOMINATION_SHARE]: "shared",
};

/**
 * campaignKey → the steps that key's activity proves. Absent from the map means
 * the fan has no recorded activity there, which is NOT the same as "not done"
 * once the feed is truncated — the caller decides, via `stepsKnown`.
 */
export function stepsByCampaign(rows: ActivityInput[]): Map<string, Set<ChecklistStepId>> {
  const out = new Map<string, Set<ChecklistStepId>>();
  for (const row of rows) {
    const step = STEP_FOR_ACTIVITY[row.activity_type];
    if (!step) continue;
    const key = campaignKey(row.podcast_slug, nomineeKey(row.nominee));
    if (!key) continue;
    const set = out.get(key) ?? new Set<ChecklistStepId>();
    set.add(step);
    out.set(key, set);
  }
  return out;
}

/**
 * WHEN each step happened, from the same feed rows. Kept separate from
 * `stepsByCampaign` so the "did it happen" answer stays a plain Set: a date is
 * an enhancement the drill-downs use, and a step is still done when the row
 * carries no timestamp.
 *
 * Earliest wins per step — the first time a fan did a thing is the date that
 * means something to them, and a fan who comments twice has not "commented"
 * on the later date.
 */
export function stepDatesByCampaign(
  rows: ActivityInput[],
): Map<string, Partial<Record<ChecklistStepId, string>>> {
  const out = new Map<string, Partial<Record<ChecklistStepId, string>>>();
  for (const row of rows) {
    const step = STEP_FOR_ACTIVITY[row.activity_type];
    if (!step || !row.created_at) continue;
    const key = campaignKey(row.podcast_slug, nomineeKey(row.nominee));
    if (!key) continue;
    const dates = out.get(key) ?? {};
    const existing = dates[step];
    if (!existing || row.created_at < existing) dates[step] = row.created_at;
    out.set(key, dates);
  }
  return out;
}

/* ── Campaigns ───────────────────────────────────────────────────── */

function displayName(nominee: FavoriteInput["nominee"]): string {
  const full = [nominee?.first_name, nominee?.last_name].filter(Boolean).join(" ").trim();
  if (full) return full;
  if (nominee?.username) return nominee.username;
  const handle = nominee?.x_handle?.replace(/^@/, "");
  return handle || "This guest";
}

/** Slug-first guest segment, so an X-less nominee still gets a real link. */
function guestSegment(nominee: FavoriteInput["nominee"]): string | null {
  return nominee?.slug || nominee?.username || nominee?.x_handle?.replace(/^@/, "") || null;
}

/**
 * The fan's campaigns: one per favorited nomination (every vote auto-favorites,
 * so this list IS "what I back"). A row that cannot be linked is dropped rather
 * than rendered as a dead card.
 *
 * `activityComplete` is the caller's answer to "did we read the fan's WHOLE
 * history?". When false, a campaign with no matching activity gets
 * `stepsKnown: false` — its steps are genuinely unknown, and the UI must not
 * claim the work is undone. A campaign that DID match is known either way:
 * finding the evidence does not depend on having read every page.
 */
export function buildCampaigns(
  favorites: FavoriteInput[],
  boards: Map<string, BoardRow[]>,
  steps: Map<string, Set<ChecklistStepId>>,
  activityComplete: boolean,
  /**
   * AUTHORITATIVE reads, keyed by `<podcast_id>:<nominee_profile_id>`, and the
   * reason the checklist stopped lying. Both cover the fan's WHOLE history, so
   * a `false` here is a real "not done" rather than "the paginated feed did
   * not reach it". `null` means the read has not answered yet (or failed), in
   * which case these two steps fall back to the feed like the others.
   */
  votedIds: Set<string> | null = null,
  boostedIds: Set<string> | null = null,
  /** When each step happened, where the feed recorded it (stepDatesByCampaign). */
  stepDates: Map<string, Partial<Record<ChecklistStepId, string>>> | null = null,
  /** ISO date of the fan's boost per campaign id, from the boost read. */
  boostDates: Map<string, string> | null = null,
  /**
   * The fan's own pledges, keyed the same way, from `useUserPledges` (P6a U7).
   *
   * A THIRD authoritative read, and the third member of the `stepsKnown` exempt
   * class. `null` means the read has not answered, in which case the step falls
   * back to the feed like the others -- and since the feed has no pledge source
   * at all, that fallback yields `false`, i.e. ABSENT rather than undone.
   *
   * `stands` is `pledgeStandsNow`'s answer and `state` is its label, both computed
   * by the caller so this pure function has no lifecycle knowledge of its own.
   */
  pledgeByCampaign: Map<string, { stands: boolean; state: string | null; at?: string | null; amountCents?: number | null }> | null = null,
  /**
   * THE VOTE TOTAL PER CAMPAIGN, keyed `<podcast_id>:<nominee_profile_id>`, from
   * the same whole-history batch that answers `votedIds`
   * (`POST /api/v2/batch-vote-status` with `include_counts`).
   *
   * It BEATS the per-podcast board row, and that is the point: the board is the
   * show's top 100, so a nominee outside it came back with no row at all and the
   * card had no count to state. The board is still read -- it is the only source
   * of the money figures and the weekly delta -- but it is no longer what decides
   * whether a card can say how many people want this conversation.
   *
   * `null` (the read has not answered) leaves the board in charge, and a campaign
   * neither source resolved gets `votesKnown: false` rather than a zero.
   */
  voteCounts: Map<string, number> | null = null,
): Campaign[] {
  const campaigns: Campaign[] = [];

  for (const favorite of favorites) {
    const podcastSlug = favorite.podcast?.slug ?? null;
    const segment = guestSegment(favorite.nominee);
    if (!podcastSlug || !segment) continue;

    const board = boards.get(favorite.podcast_id) ?? [];
    const row = board.find((r) => r.nominee_profile_id === favorite.nominee_profile_id);

    const key = campaignKey(podcastSlug, nomineeKey(favorite.nominee));
    const done = key ? steps.get(key) : undefined;
    const id = `${favorite.podcast_id}:${favorite.nominee_profile_id}`;
    const voted = votedIds ? votedIds.has(id) : (done?.has("voted") ?? false);
    const boosted = boostedIds ? boostedIds.has(id) : (done?.has("boosted") ?? false);
    const pledge = pledgeByCampaign?.get(id);
    const batchVotes = voteCounts?.get(id);

    campaigns.push({
      id,
      podcastId: favorite.podcast_id,
      nomineeXHandle: favorite.nominee?.x_handle ?? null,
      // The favourites feed is profile-keyed, so every real row has this; it is
      // what the card's activity lookup keys on, and the only identity an
      // X-less nominee has.
      nomineeProfileId: favorite.nominee_profile_id,
      // SPREAD, not an assignment of zeros: absence of money is absence of the
      // fields, so no renderer is handed a zero it has to remember to hide.
      ...(row?.pledge_total_cents ? { pledgeTotalCents: row.pledge_total_cents } : {}),
      ...(row?.boost_total_cents ? { boostTotalCents: row.boost_total_cents } : {}),
      guestName: displayName(favorite.nominee),
      guestImageUrl: favorite.nominee?.image_url ?? null,
      podcastName: favorite.podcast?.name ?? "this show",
      podcastImageUrl: favorite.podcast?.image_url ?? "",
      href: `/podcasts/${podcastSlug}/guests/${segment}`,
      // A count nobody gave us is UNKNOWN, never 0 -- 0 is a real claim
      // ("nobody wants this") about a nomination this fan chose to back. The
      // batch read answers for every campaign; the board only for the top 100
      // of each show, which is why it is the fallback rather than the source.
      votes: batchVotes ?? row?.votes_count ?? 0,
      votesKnown: batchVotes !== undefined || typeof row?.votes_count === "number",
      votesThisWeek: row?.votes_count_period,
      votedOn: (key ? stepDates?.get(key)?.voted : undefined) ?? null,
      steps: {
        voted,
        commented: done?.has("commented") ?? false,
        topic: done?.has("topic") ?? false,
        shared: done?.has("shared") ?? false,
        boosted,
        // Ticks only while the pledge STANDS (P6-R5), so a revocation un-ticks
        // it and the step is re-offered as an invitation.
        pledged: pledge?.stands ?? false,
      },
      // Three-valued: absent when the fan never pledged here, so a fan with no
      // pledge stays out of the drill-down entirely.
      ...(pledge ? { pledgeState: pledge.state, pledgeAmountCents: pledge.amountCents ?? null } : {}),
      // Still about the FEED-derived steps only (comment / topic / share).
      // The two batch reads answer for every campaign, so they never depend on
      // how far the feed got.
      stepsKnown: activityComplete || (done?.size ?? 0) > 0,
      stepDates: {
        ...(key ? (stepDates?.get(key) ?? {}) : {}),
        // The boost read carries paid_at, which the feed never sees.
        ...(boostDates?.has(id) ? { boosted: boostDates.get(id) as string } : {}),
      },
    });
  }

  return campaigns;
}

/* ── Updates ─────────────────────────────────────────────────────── */

const UPDATE_KIND: Record<GlobalActivityInput["type"], UpdateRow["kind"]> = {
  vote: "vote",
  topic: "topic",
  question: "topic",
};

const UPDATE_VERB: Record<GlobalActivityInput["type"], string> = {
  vote: "voted for this nomination",
  topic: "suggested a topic",
  question: "asked a question",
};

/** The most updates the panel lists: also its fixed frame's rows (the panel is its own boundary). */
export const UPDATE_ROWS = 8;

/**
 * Other people's activity ON the fan's own campaigns, taken from the public
 * global feed and matched by the nomination's show and nominee ids (a
 * campaign's id is `<podcast_id>:<nominee_profile_id>`). Nothing is
 * synthesised: a campaign with no matching rows simply contributes none, and
 * the panel shows its empty state when the whole list is empty.
 */
export function updatesForCampaigns(
  rows: GlobalActivityInput[],
  campaigns: Campaign[],
  now: number,
  limit = UPDATE_ROWS,
): UpdateRow[] {
  const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));

  const out: UpdateRow[] = [];
  for (const row of rows) {
    if (!row.podcast_id || !row.nominee_profile_id) continue;
    const campaign = byId.get(`${row.podcast_id}:${row.nominee_profile_id}`);
    if (!campaign) continue;
    out.push({
      id: row.id,
      kind: UPDATE_KIND[row.type],
      actorName: row.actor.name || null,
      text: UPDATE_VERB[row.type],
      campaignId: campaign.id,
      timeAgo: timeAgo(row.created_at, now),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Relative time against an explicit `now`, never `Date.now()` read inside the
 * formatter: a caller that renders during SSR or prerender would otherwise bake
 * the build machine's clock into the HTML and mismatch on hydration (g116).
 */
export function timeAgo(iso: string, now: number): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "recently";
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;
  return `${Math.round(days / 30)}mo`;
}

/* ── Pledges (applied on the client) ─────────────────────────────── */

/** The subset of a pledge contract (`GET /api/v2/pledges`) this page reads. */
export interface PledgeInput {
  podcast_id: string | null;
  nominee_profile_id: string | null;
  status: Parameters<typeof pledgeContractStands>[0]["status"];
  conditional_status: Parameters<typeof pledgeContractStands>[0]["conditional_status"];
  created_at?: string | null;
  total_amount_cents?: number | null;
}

export type PledgeByCampaign = Map<string, { stands: boolean; state: string | null; at?: string | null; amountCents?: number | null }>;

/**
 * The fan's pledges per campaign, keyed `<podcast_id>:<nominee_profile_id>` —
 * `useFanHomeData`'s `pledgeByCampaign`, verbatim in rule: a podcast-level
 * pledge (no nominee) belongs to no card; with several on one nomination the
 * STANDING one wins, and among terminal rows the newest.
 */
export function pledgesByCampaign(pledges: PledgeInput[]): PledgeByCampaign {
  const map: PledgeByCampaign = new Map();
  for (const p of pledges) {
    if (!p.podcast_id || !p.nominee_profile_id) continue;
    const id = `${p.podcast_id}:${p.nominee_profile_id}`;
    const stands = pledgeContractStands(p);
    const entry = { stands, state: pledgeStateLabel(p.status, p.conditional_status), at: p.created_at ?? null, amountCents: p.total_amount_cents ?? null };
    const seen = map.get(id);
    if (!seen) {
      map.set(id, entry);
      continue;
    }
    if (stands && !seen.stands) map.set(id, entry);
    else if (stands === seen.stands && (entry.at ?? "") > (seen.at ?? "")) map.set(id, entry);
  }
  return map;
}

/** What the fan has pledged, in cents, across STANDING pledges only. */
export function standingPledgeCents(pledges: PledgeInput[]): number {
  let cents = 0;
  for (const p of pledges) if (pledgeContractStands(p)) cents += p.total_amount_cents ?? 0;
  return cents;
}

/**
 * The server-built campaigns with the pledge read folded in — exactly the
 * fields `buildCampaigns` sets from `pledgeByCampaign`: the `pledged` step ticks
 * only while the pledge stands, and `pledgeState`/`pledgeAmountCents` are present
 * only where the fan pledged at all.
 */
export function withPledges(campaigns: Campaign[], pledges: PledgeByCampaign): Campaign[] {
  if (pledges.size === 0) return campaigns;
  return campaigns.map((c) => {
    const pledge = pledges.get(c.id);
    if (!pledge) return c;
    return {
      ...c,
      steps: { ...c.steps, pledged: pledge.stands },
      pledgeState: pledge.state,
      pledgeAmountCents: pledge.amountCents ?? null,
    };
  });
}
