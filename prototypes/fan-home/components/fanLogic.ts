/**
 * Pure logic for the fan home launchpad. No React, no DOM, no data imports —
 * unit-testable without rendering (the exploreLogic.ts pattern).
 *
 * The one real-app import is getFOMOMilestone: the SAME helper every shipping
 * surface uses for "next goal", so the prototype's meters can never disagree
 * with the product's own milestone math.
 */
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import type { ActionRow, Campaign, ChecklistStepId, WatchEpisode } from "./types";

export const STEP_ORDER: ChecklistStepId[] = [
  "voted",
  "commented",
  "topic",
  "shared",
  "boosted",
  // Last, deliberately: it is the only step that asks for money, and offering it
  // ahead of the free ways to help would read as the page's first ask.
  "pledged",
];

/**
 * Per-step vocabulary. `done` is the state chip; `todo` is the imperative the
 * card's CTA carries. Every step is a fact about the fan that some endpoint can
 * actually answer, which is what keeps this a checklist and not an invented
 * gamification axis. Two sources, and the difference matters:
 *
 *  - voted   → POST /api/v2/batch-vote-status, a batch read over the fan's
 *              WHOLE signature history (50 nominations per call, X-less safe
 *              via nominee_profile_id). AUTHORITATIVE.
 *  - boosted → GET /api/v2/nomination-boosts/mine, the caller's own completed
 *              boosts across every nomination. AUTHORITATIVE.
 *  - pledged → `useUserPledges` (GET /api/v2/pledges), the caller's whole pledge
 *              history through `pledgeStandsNow` (P6-R5). AUTHORITATIVE, and the
 *              only step that can UN-tick: a revoked or lapsed pledge stops
 *              standing, so the step is re-offered as an invitation.
 *  - commented / topic / shared → `/api/v2/profiles/[username]/activity`
 *              (`get_user_activity_feed`), which PAGINATES at 10 rows, so an
 *              absent row means "not seen", never "not done" (see stepsKnown).
 */
export const STEP_META: Record<ChecklistStepId, { done: string; todo: string }> = {
  voted: { done: "Voted", todo: "Cast your vote" },
  commented: { done: "Commented", todo: "Say why it matters" },
  topic: { done: "Topic filed", todo: "Suggest a topic" },
  shared: { done: "Shared", todo: "Share it" },
  boosted: { done: "Boosted", todo: "Boost this nomination" },
  // "Pledged" past tense for a pledge that STANDS -- not "Pledging", which would
  // imply something is in progress, and not a figure: the amount is the fan's own
  // business and lives on /pledges.
  pledged: { done: "Pledged", todo: "Pledge this nomination" },
};

/**
 * The steps that EXIST on this deployment, in order.
 *
 * `pledged` is real work a fan can do, but only where the pledging UI is on
 * (`lib/pledging/pledgingUi`). Counting it unconditionally is what made a
 * production card read "3 of 6 done" against a ladder whose sixth rung is
 * invisible, and offer a `#pledge` CTA that scrolls to a section the page does
 * not render. The gate belongs here, once, rather than at each renderer:
 * `nextStep`, `stepsDone` and the tracker all ask this function what the ladder
 * is, so they cannot disagree about its length.
 *
 * The caller passes the answer rather than this module reading the hook, so it
 * stays pure and the page reads the flag ONCE per render (FanHomeView) instead
 * of once per card.
 */
export function visibleSteps(pledgingUi: boolean): ChecklistStepId[] {
  return pledgingUi ? STEP_ORDER : STEP_ORDER.filter((s) => s !== "pledged");
}

/**
 * The steps whose doneness comes from a batch read over the fan's WHOLE
 * history, so they are known for every campaign no matter how far the
 * paginated activity feed got: `voted` (batch-vote-status), `boosted`
 * (nomination-boosts/mine) and `pledged` (useUserPledges).
 *
 * This is the `stepsKnown` exempt class named in types.ts, and it is what the
 * unknown-history tracker is allowed to state.
 */
export const PROVEN_STEPS: ChecklistStepId[] = ["voted", "boosted", "pledged"];

/**
 * What a campaign with an UNREADABLE history can honestly claim.
 *
 * The feed pages at 10 rows, so comment / topic / share are genuinely unknown
 * there and rendering them as hollow dots would assert "not done" about work
 * the fan may well have done. These three come from whole-history reads, so a
 * `true` here is a fact. Only the true ones are returned: the tracker states
 * what is proven and says nothing at all about the rest.
 */
export function provenSteps(c: Campaign, pledgingUi: boolean): ChecklistStepId[] {
  const visible = new Set(visibleSteps(pledgingUi));
  return PROVEN_STEPS.filter((s) => visible.has(s) && c.steps[s]);
}

export function nextStep(c: Campaign, pledgingUi: boolean): ChecklistStepId | null {
  return visibleSteps(pledgingUi).find((s) => !c.steps[s]) ?? null;
}

/**
 * Where a given step is actually performed.
 *
 * These used to be `?f=<section>` links, which only SCROLL — and scrolling to
 * a section is not the same as being able to do the thing (Ankit). The
 * nomination page now honours `?engage=voice|rally`, which opens the flow on
 * arrival, so a row that says "Say why it matters" lands the fan in the
 * control rather than somewhere near it.
 *
 *  - commented / topic → the Add Your Voice flow
 *  - shared            → the rally form
 *  - voted / boosted   → the bare page: both controls are in the hero and the
 *                        sticky rail, visible without scrolling, and neither
 *                        has a flow to open.
 */
const STEP_ENGAGE: Partial<Record<ChecklistStepId, "voice" | "rally">> = {
  commented: "voice",
  topic: "voice",
  shared: "rally",
  // `pledged` is deliberately NOT here. The nomination page's own deep link for
  // the pledge flow is `#pledge` (P5's AR-A), not `?engage=`, and it is handled in
  // stepHref instead of bent into this map -- a wrong param scrolls nowhere and
  // silently produces a dead control, which is what this map exists to prevent.
};

/**
 * The one step whose control is reached by a HASH rather than a query param.
 * Kept beside the map that does NOT hold it, so the omission reads as a decision.
 */
const PLEDGE_DEEP_LINK = "#pledge";

export function stepHref(c: Campaign, step: ChecklistStepId): string {
  if (step === "pledged") return `${c.href}${PLEDGE_DEEP_LINK}`;
  const engage = STEP_ENGAGE[step];
  return engage ? `${c.href}?engage=${engage}` : c.href;
}

export function stepsDone(c: Campaign, pledgingUi: boolean): number {
  return visibleSteps(pledgingUi).filter((s) => c.steps[s]).length;
}

/**
 * The one move a board card offers when the checklist has nothing left to
 * point at. Filing a question is the only act with NO per-user read at all
 * (`/api/v2/topics` has no creator filter), so it is apt for anybody: it can
 * never nag a fan about work they have already done, and it never asks for
 * money. That is why it beats "Boost this nomination" here, which would be the
 * page's first ask made to the fan who has done the most.
 */
export const TERMINAL_CTA_LABEL = "Ask a question";

/** What a card's one primary control says and where it lands. */
export interface CardPrimary {
  label: string;
  href: string;
  ariaLabel: string;
}

/**
 * THE CARD'S PRIMARY CTA — one ladder, one source, for the card and the table
 * alike, so the two can never disagree about a fan's next move.
 *
 *  1. history readable and a step still open -> that step's imperative, landing
 *     in its own control. The violet dot and the button name the same act: the
 *     tracker is the map, the button is the door.
 *  2. history readable and everything done -> "Ask a question". A dead-end card
 *     with no control at all was the state this replaces.
 *  3. history UNREADABLE -> "Ask a question" as well, and this is the branch
 *     that matters. Comment / topic / share may already be done, so offering
 *     one risks telling a fan to redo their own work; boost IS readable but is
 *     a money ask, and this module's own rule is free ways first.
 *
 * Deliberately DETERMINISTIC — no rotation. The next-actions band rotates
 * (`nextMoveFor`) so three adjacent rows do not repeat, but a card's control
 * changing label when the board re-sorts reads as an unstable button.
 * Repetition down a fresh board is honest: it is a checklist.
 */
export function cardPrimaryFor(c: Campaign, pledgingUi: boolean): CardPrimary {
  const where = `${c.guestName} on ${c.podcastName}`;
  const step = c.stepsKnown ? nextStep(c, pledgingUi) : null;
  if (step) {
    return {
      label: STEP_META[step].todo,
      href: stepHref(c, step),
      ariaLabel: `${STEP_META[step].todo}: ${where}`,
    };
  }
  return {
    label: TERMINAL_CTA_LABEL,
    // Same flow as a topic: both are "say something about this nomination".
    href: stepHref(c, "topic"),
    ariaLabel: `${TERMINAL_CTA_LABEL}: ${where}`,
  };
}

/**
 * The fan's OWN vote as a ticker line, for a campaign whose room is otherwise
 * quiet. `You voted 12d ago` is a fact this page already holds — `votedOn` is
 * the timestamp the fan's activity feed recorded — so a card that would
 * otherwise sit blank says the one true thing about itself.
 *
 * Returns undefined unless BOTH the date parses and the caller has a snapshot
 * to age it against: a line reading "You voted" with no age is worse than the
 * reserved blank, and an age measured against the wall clock would disagree
 * between server and client (g116). A campaign with real room activity never
 * reaches this — other people's movement is the better line.
 */
export function selfActivity(
  c: Campaign,
  asOf: string | undefined,
): { id: string; kind: string; actorName: string; createdAt: string }[] | undefined {
  if (!asOf || !c.steps.voted || !c.votedOn) return undefined;
  // ISO ONLY. `votedOn` is an ISO timestamp on live rows and a display string
  // ("Apr 2") on the seeded ones, and V8 happily parses the latter into 2001 —
  // so a bare Date.parse guard would have a sample card claiming "24y ago".
  if (!/^\d{4}-\d{2}-\d{2}/.test(c.votedOn)) return undefined;
  if (!Number.isFinite(Date.parse(c.votedOn))) return undefined;
  return [{ id: `self-vote-${c.id}`, kind: "vote", actorName: "You", createdAt: c.votedOn }];
}

export function campaignGoal(votes: number): number {
  return getFOMOMilestone(votes);
}

/** "165 to 1,350" — the meter's caption, always against the shared goal math. */
export function goalCaption(votes: number): string {
  const goal = campaignGoal(votes);
  return `${formatCount(goal - votes)} to ${formatCount(goal)}`;
}

export type CampaignStatus = "closing-in" | "surging" | "steady";

/**
 * Closing-in beats surging: a campaign 5 votes from its goal is news even if
 * quiet this week. Thresholds: within max(12, 5%) of goal → closing-in;
 * >= 25 votes this week → surging.
 */
export function campaignStatus(c: Campaign): CampaignStatus {
  const goal = campaignGoal(c.votes);
  if (goal - c.votes <= Math.max(12, goal * 0.05)) return "closing-in";
  // A campaign with no weekly figure can never read as "surging": absent is
  // not the same as zero, and it is certainly not the same as momentum.
  if ((c.votesThisWeek ?? 0) >= 25) return "surging";
  return "steady";
}

export const STATUS_LABEL: Record<CampaignStatus, string> = {
  "closing-in": "Closing in",
  surging: "Surging",
  steady: "Steady",
};

/**
 * The "next actions" band derives from the SAME campaigns the board renders,
 * so band, board and masthead rail can never disagree (the hs4 TabStats rule).
 *
 * Priority: an unvoted campaign first (the one step only this fan can take),
 * then closing-in campaigns (one action moves a goal), then by week momentum.
 * Capped at 3 campaign rows; unwatched breakdowns append one more.
 */
export function buildNextActions(
  campaigns: Campaign[],
  episodes: WatchEpisode[],
  /**
   * Same gate as the checklist ladder, and for the same reason: with the
   * pledging UI off, "Pledge this nomination" links to `#pledge` on a page that
   * renders no pledge section, so the band would offer a control that goes
   * nowhere. Defaults to OFF, which is production.
   */
  pledgingUi: boolean = false,
): ActionRow[] {
  // Every campaign here came from the fan's favourites, and voting is what
  // creates a favourite, so "cast your vote" is almost never the real next
  // move — it was only ever offered because a truncated activity feed could
  // not find the vote row. The band now offers the moves that come AFTER a
  // vote, and each is an invitation ("Suggest a topic"), never a claim about
  // what the fan has or has not done.
  const rank = (c: Campaign): number => {
    // Campaigns with a tracked step still open lead; a campaign with nothing
    // left to prove still earns a row (Ask and Boost never resolve) but sorts
    // behind them, so the band leads with real gaps.
    const openTracked = !c.steps.commented || !c.steps.topic || !c.steps.shared;
    if (c.stepsKnown && openTracked && campaignStatus(c) === "closing-in") return 0;
    if (c.stepsKnown && openTracked) return 1;
    if (!c.stepsKnown) return 2;
    return 3;
  };

  const rows: ActionRow[] = campaigns
    .filter((c) => c.href)
    .sort(
      (a, b) => rank(a) - rank(b) || (b.votesThisWeek ?? b.votes) - (a.votesThisWeek ?? a.votes),
    )
    .slice(0, 3)
    .map((c, i) => {
      const move = nextMoveFor(c, i, pledgingUi);
      return {
        id: `campaign-${c.id}`,
        chip: move.chip,
        // Colon, not em dash: banned in user-facing copy (d7).
        label: `${move.label}: ${c.guestName} on ${c.podcastName}`,
        detail: move.detail(c),
        href: move.href(c),
      };
    });

  const unwatched = episodes.filter((e) => e.kind === "watchlist");
  if (unwatched.length > 0) {
    rows.push({
      id: "episodes-watchlist",
      chip: "Watch",
      label: `${unwatched.length} new ${unwatched.length === 1 ? "breakdown" : "breakdowns"} in your watchlist`,
      detail: unwatched.map((e) => e.title).join(" · "),
      href: "#your-episodes",
    });
  }
  return rows;
}

/**
 * The moves a fan can make on a nomination they already back. Ordered by what
 * actually moves a campaign: say why (the comment other fans read), shape the
 * conversation, bring people, then money.
 *
 * A move is offered when its step is UNPROVEN — either genuinely undone, or
 * unknown because the activity feed is paginated. That is safe here precisely
 * because these are invitations rather than accusations: "Suggest a topic"
 * costs a fan nothing if they already have, whereas "you haven't voted" told
 * people something false about themselves.
 *
 * `boost` and `question` have NO per-user read at all (no per-profile boost
 * endpoint; /api/v2/topics has no creator filter), so they can only ever be
 * offered, never ticked — which is exactly why they sit last.
 */
type NextMove = {
  chip: string;
  label: string;
  detail: (c: Campaign) => string;
  href: (c: Campaign) => string;
};

const MOVES: NextMove[] = [
  {
    chip: "Comment",
    label: "Say why it matters",
    detail: (c) => `${formatCount(c.votes)} votes so far. Your reason is what other fans read.`,
    href: (c) => stepHref(c, "commented"),
  },
  {
    chip: "Topic",
    label: "Suggest a topic",
    detail: () => "Shape what they actually talk about.",
    href: (c) => stepHref(c, "topic"),
  },
  {
    chip: "Ask",
    label: "Ask a question",
    detail: () => "Put a question to the guest. Fans upvote the ones they want answered.",
    // Same flow as a topic: both are "say something about this nomination".
    href: (c) => stepHref(c, "topic"),
  },
  {
    chip: "Rally",
    label: "Rally more friends",
    detail: (c) => goalCaption(c.votes),
    href: (c) => stepHref(c, "shared"),
  },
  {
    chip: "Boost",
    label: "Boost this nomination",
    detail: () => "Put weight behind it so the show can see the demand.",
    href: (c) => c.href,
  },
  {
    chip: "Pledge",
    label: "Pledge this nomination",
    // States the MECHANISM rather than an amount or an outcome: nothing is
    // charged now, and a line promising what a pledge achieves would be a claim
    // the product cannot keep while charging is off.
    detail: () => "Save a card now. Nothing is charged unless the episode is confirmed.",
    href: (c) => stepHref(c, "pledged"),
  },
];

/**
 * Pick a move for a campaign. Unproven steps win; `offset` rotates the choice
 * so three rows do not all read "Say why it matters".
 */
function nextMoveFor(c: Campaign, offset: number, pledgingUi: boolean): NextMove {
  // THE INVARIANT: unknown history is never used to pick a move. Which steps
  // count as known differs by SOURCE, which is the whole point:
  //  - Ask     has no per-user read at all, so it is always apt.
  //  - Boost   comes from a batch read over the fan's whole history, so it is
  //            known for every campaign regardless of how far the feed got.
  //  - Pledge  likewise, from `useUserPledges` through pledgeStandsNow.
  //  - Comment / Topic / Rally come from the PAGINATED activity feed, so they
  //            are only offered when that feed actually resolved this campaign.
  const offered = MOVES.filter((m) => pledgingUi || TRACKED_BY_MOVE[m.chip] !== "pledged");
  const eligible = offered.filter((m) => {
    const step = TRACKED_BY_MOVE[m.chip];
    if (!step) return true;
    if (step === "boosted") return !c.steps.boosted;
    if (step === "pledged") return !c.steps.pledged;
    return c.stepsKnown && !c.steps[step];
  });
  const pool = eligible.length > 0 ? eligible : offered;
  return pool[offset % pool.length];
}

/** Which checklist step, if any, a move's doneness can be read from. Only Ask
 *  is absent now: /api/v2/topics has no per-creator filter, so nothing can say
 *  whether this fan asked a question here. */
const TRACKED_BY_MOVE: Record<string, ChecklistStepId | undefined> = {
  Comment: "commented",
  Topic: "topic",
  Rally: "shared",
  // Boost became readable when /api/v2/nomination-boosts/mine landed, so it is
  // no longer offered to someone who has already boosted. Ask stays untracked:
  // /api/v2/topics has no per-creator filter.
  Boost: "boosted",
  // Pledge is readable for the same reason Boost is: `useUserPledges` answers over
  // the fan's whole history, so it is never offered to someone whose pledge here
  // still stands.
  Pledge: "pledged",
};

/** Locale pinned so SSR and client can't disagree (the g65/f34 rule). */
export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

/**
 * The masthead rail's engagement totals, counted off the SAME campaign rows
 * the board renders (one source, the hs4 TabStats rule). Questions live
 * outside the checklist (topics type=question has no per-user filter —
 * NEEDS-ENDPOINT), so the caller supplies that seeded figure.
 */
export function engagementTotals(campaigns: Campaign[]): {
  votes: number;
  comments: number;
  shares: number;
  topics: number;
  boosts: number;
  pledges: number;
} {
  // Deliberately a plain loop, NOT `const count = (k) => campaigns.filter(...)`
  // called four times. The minifier in `next build` inlines that helper, renames
  // the `campaigns` parameter, and then substitutes the new name into only the
  // FIRST inlined copy — the other three keep referencing `campaigns`, which no
  // longer exists in the mangled scope. That shipped as a hard
  // "ReferenceError: campaigns is not defined" on the deployed preview while dev
  // (unminified) was perfectly happy. A loop has nothing to inline.
  const totals = { votes: 0, comments: 0, shares: 0, topics: 0, boosts: 0, pledges: 0 };
  for (const c of campaigns) {
    // Votes and boosts come from batch reads over the fan's WHOLE history, so
    // they are countable even when the paginated feed never reached this
    // campaign. The other three depend on the feed, so an unresolved campaign
    // contributes nothing to them rather than a zero that understates the fan.
    if (c.steps.voted) totals.votes += 1;
    if (c.steps.boosted) totals.boosts += 1;
    // Same exempt class: a batch read over the fan's whole pledge history, so it
    // is countable even where the paginated feed never reached. It counts
    // STANDING pledges only, so this number goes DOWN on a revocation -- the
    // honest behaviour, and the reason the drill-down labels states.
    if (c.steps.pledged) totals.pledges += 1;
    if (!c.stepsKnown) continue;
    if (c.steps.commented) totals.comments += 1;
    if (c.steps.shared) totals.shares += 1;
    if (c.steps.topic) totals.topics += 1;
  }
  return totals;
}

/**
 * Weak-count rule (t61): a count under 25 never renders as a numeral — a
 * "3 votes" badge on a suggestion argues against itself. Below the floor the
 * suggestion sells earliness instead.
 */
export function suggestionVotesLabel(votes: number): string {
  return votes >= 25 ? `${formatCount(votes)} votes` : "Early: be one of the first voices";
}

/**
 * Is this recommendation a nomination the fan already backs?
 *
 * Personalized recommendations (`/api/v2/nominations/recommended`) carry NO
 * nominee profile id, so matching `<podcast>:<nominee_profile_id>` alone never
 * matched them and the fan's own campaigns came back under "Suggested for
 * you". Also matched on the nomination's page URL and on show + handle.
 */
export function isBackedRecommendation(
  n: {
    top_podcast_id: string;
    nominee_profile_id?: string | null;
    x_handle?: string | null;
    nominee?: { slug?: string | null } | null;
    podcast?: { slug?: string | null } | null;
  },
  campaigns: Pick<Campaign, "id" | "href" | "podcastId" | "nomineeXHandle">[],
): boolean {
  const handle = (value: string | null | undefined) => (value ?? "").trim().toLowerCase().replace(/^@/, "");
  const segment = n.nominee?.slug || n.x_handle?.replace(/^@/, "") || "";
  const url = n.podcast?.slug && segment ? `/podcasts/${n.podcast.slug}/guests/${segment}` : null;
  return campaigns.some(
    (c) =>
      c.id === `${n.top_podcast_id}:${n.nominee_profile_id}` ||
      (url !== null && c.href === url) ||
      (!!c.podcastId && c.podcastId === n.top_podcast_id && !!c.nomineeXHandle && !!n.x_handle && handle(c.nomineeXHandle) === handle(n.x_handle)),
  );
}

