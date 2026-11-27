/**
 * THE CHAMPION HUB'S RULES, pure and tested.
 *
 * One module answers three questions for two surfaces (the progress banner at the top of the
 * nomination page and the Champion Hub modal), so the two can never disagree about what a fan
 * has done or what they should do next:
 *
 *   1. Which ways to help does this page offer, and which has this fan already done?
 *      (`buildChampionActions`, `nextChampionAction`)
 *   2. What happened on this nomination since the fan last looked? (`summarizeActivitySince`)
 *   3. When did they last look? (`readLastSeen` / `writeLastSeen`, per-browser only)
 *
 * A CHECKMARK IS A CLAIM, so an action is only `done` when the page holds a read that proves
 * it: a signature for the vote, the signature's comment for the voice, the viewer's own boost
 * total for the boost. Sharing has no per-fan read, so it
 * is NEVER marked done, however many times the fan shares. It stays offered instead.
 */
import type { V3Activity } from "@/lib/podcast/v3Types";

export type ChampionActionId =
  | "vote"
  | "share"
  | "voice"
  | "question"
  | "highlight"
  | "boost"
  | "pledge"
  | "card";

export interface ChampionActionInput {
  hasVoted: boolean;
  hasComment: boolean;
  hasBoosted: boolean;
  boostAvailable: boolean;
  /** The page takes pledges (the nomination page's `pledgeReady`, the same gate as its own Pledge button). */
  pledgeAvailable: boolean;
  /** The page renders a share-card section to point at. */
  cardsAvailable: boolean;
  /** The page renders a topics/questions section to point at. */
  questionsAvailable: boolean;
  /** The page renders the "What people are saying" section to point at. */
  highlightsAvailable: boolean;
}

export interface ChampionAction {
  id: ChampionActionId;
  done: boolean;
  /**
   * Listed so fans know it is coming, but not actionable yet and not counted toward
   * "N of M done" (nobody can finish it). Pledging, on a page that does not take pledges
   * yet (Brian, 2026-09-26); where it does, pledging is an act like any other.
   */
  comingSoon?: boolean;
}

/**
 * The display order is the order of impact on the nomination: the vote is the unit the host
 * reads, a share is what brings the next votes, a comment is what makes the vote legible, a
 * question shapes the conversation, and money sits after the free acts.
 */
const ORDER: ChampionActionId[] = [
  "vote",
  "share",
  "voice",
  "question",
  "highlight",
  "boost",
  "pledge",
  "card",
];

export function buildChampionActions(input: ChampionActionInput): ChampionAction[] {
  const available: Record<ChampionActionId, boolean> = {
    vote: true,
    share: true,
    voice: true,
    question: input.questionsAvailable,
    highlight: input.highlightsAvailable,
    boost: input.boostAvailable,
    pledge: true,
    card: input.cardsAvailable,
  };
  const done: Record<ChampionActionId, boolean> = {
    vote: input.hasVoted,
    // No per-fan share read exists, so a share is never claimed as done.
    share: false,
    voice: input.hasComment,
    question: false,
    highlight: false,
    boost: input.hasBoosted,
    // No per-fan pledge read on the page, so a pledge is never claimed as done either.
    pledge: false,
    card: false,
  };
  return ORDER.filter((id) => available[id]).map((id) =>
    id === "pledge" && !input.pledgeAvailable ? { id, done: false, comingSoon: true } : { id, done: done[id] },
  );
}

/** The acts a fan can actually do today: the denominator of "N of M done". */
export function countableChampionActions(actions: ChampionAction[]): ChampionAction[] {
  return actions.filter((a) => !a.comingSoon);
}

/**
 * The ONE next step the banner offers. Before a vote it is always the vote, since every other
 * act on the page hangs off it. After the vote: say why (if they have not), otherwise share,
 * which is always available and never "done".
 */
export function nextChampionAction(actions: ChampionAction[]): ChampionActionId {
  const byId = new Map(actions.map((a) => [a.id, a]));
  if (!byId.get("vote")?.done) return "vote";
  if (byId.has("voice") && !byId.get("voice")?.done) return "voice";
  return "share";
}

/** The acts this fan has provably done, in display order. */
export function doneChampionActions(actions: ChampionAction[]): ChampionActionId[] {
  return actions.filter((a) => a.done).map((a) => a.id);
}

// ── What happened since the fan last looked ────────────────────────────────

export interface ActivitySince {
  votes: number;
  comments: number;
  questions: number;
  topics: number;
  boosts: number;
  pledges: number;
  total: number;
  /**
   * The feed is a page, not the whole history. When EVERY row in it is newer than the cutoff,
   * the true count is at least `total` and possibly more, so the copy says "20+" rather than
   * stating a number the page does not hold.
   */
  capped: boolean;
  /** The newest row in the window, for the "Maya voted 2h ago" line. */
  latest: V3Activity | null;
}

function timeOf(a: V3Activity): number {
  const t = Date.parse(a.createdAt);
  return Number.isFinite(t) ? t : NaN;
}

export function summarizeActivitySince(
  activities: V3Activity[],
  sinceMs: number,
): ActivitySince {
  const out: ActivitySince = {
    votes: 0,
    comments: 0,
    questions: 0,
    topics: 0,
    boosts: 0,
    pledges: 0,
    total: 0,
    capped: false,
    latest: null,
  };
  const dated = activities.filter((a) => Number.isFinite(timeOf(a)));
  const fresh = dated.filter((a) => timeOf(a) > sinceMs);
  for (const a of fresh) {
    if (a.boosted) out.boosts += 1;
    else if (a.type === "pledge") out.pledges += 1;
    else if (a.type === "vote") out.votes += 1;
    else if (a.type === "comment" || a.type === "video_testimonial") out.comments += 1;
    else if (a.type === "question") out.questions += 1;
    else if (a.type === "topic") out.topics += 1;
  }
  out.total = out.votes + out.comments + out.questions + out.topics + out.boosts + out.pledges;
  out.capped = dated.length > 0 && fresh.length === dated.length;
  out.latest =
    fresh.slice().sort((a, b) => timeOf(b) - timeOf(a))[0] ??
    dated.slice().sort((a, b) => timeOf(b) - timeOf(a))[0] ??
    null;
  return out;
}

/** "5 votes, 2 questions and 1 boost". Empty string when nothing counted. */
export function describeActivityCounts(s: ActivitySince): string {
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => {
    if (n > 0) parts.push(`${n} ${n === 1 ? one : many}`);
  };
  add(s.votes, "vote", "votes");
  add(s.comments, "comment", "comments");
  add(s.questions, "question", "questions");
  add(s.topics, "topic", "topics");
  add(s.boosts, "boost", "boosts");
  add(s.pledges, "pledge", "pledges");
  if (parts.length === 0) return "";
  const joined =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return s.capped ? `${joined}, and more` : joined;
}

/** The verb a feed row states, for the "Maya voted 2h ago" line. */
export function activityVerb(a: V3Activity): string {
  if (a.boosted) return "boosted";
  switch (a.type) {
    case "vote":
      return "voted";
    case "pledge":
      return "pledged";
    case "question":
      return "asked a question";
    case "topic":
      return "suggested a topic";
    case "comment":
      return "commented";
    case "video_testimonial":
      return "recorded a video";
    case "share":
      return "shared";
    default:
      return "joined in";
  }
}

// ── When the fan last looked (per browser) ────────────────────────────────

/** A week, the window shown on a first visit when there is no previous look to compare to. */
export const FIRST_VISIT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A look counts once it is at least this old. Without a floor, a reload a few seconds later
 * would compare against the visit that just happened and always read "nothing new".
 */
export const LAST_SEEN_MIN_AGE_MS = 30 * 60 * 1000;

const LAST_SEEN_PREFIX = "dlogos:nomination-last-seen:";

export function lastSeenKey(podcastId: string, nomineeKey: string): string {
  return `${LAST_SEEN_PREFIX}${podcastId}:${nomineeKey.toLowerCase()}`;
}

export interface LastSeenRecord {
  /** The look the banner compares against. */
  previous: number | null;
  /** The look that is happening now. */
  current: number;
}

/**
 * Stored as `{ previous, current }` so that reloading within LAST_SEEN_MIN_AGE_MS keeps
 * comparing against the SAME earlier look rather than against the visit a minute ago.
 */
export function readLastSeen(key: string, now: number): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const rec = JSON.parse(raw) as Partial<LastSeenRecord>;
    const current = typeof rec.current === "number" ? rec.current : null;
    const previous = typeof rec.previous === "number" ? rec.previous : null;
    if (current === null) return null;
    // The stored look is recent: this is the same sitting, so keep its baseline.
    if (now - current < LAST_SEEN_MIN_AGE_MS) return previous;
    return current;
  } catch {
    return null;
  }
}

export function writeLastSeen(key: string, now: number): void {
  try {
    const raw = window.localStorage.getItem(key);
    let previous: number | null = null;
    if (raw) {
      const rec = JSON.parse(raw) as Partial<LastSeenRecord>;
      const current = typeof rec.current === "number" ? rec.current : null;
      const prev = typeof rec.previous === "number" ? rec.previous : null;
      previous = current !== null && now - current < LAST_SEEN_MIN_AGE_MS ? prev : current;
    }
    const next: LastSeenRecord = { previous, current: now };
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Private mode or a full quota: the banner falls back to the first-visit window.
  }
}

/** "2h ago", "3d ago". Coarse on purpose: the banner is a glance, not a log. */
export function relativeAgo(thenMs: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - thenMs) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.round(d / 30);
  return `${mo}mo ago`;
}
