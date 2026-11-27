/**
 * THE NOMINATION WELCOME MODAL'S RULES, pure and tested (Brian, 2026-09-28).
 *
 * Two questions, both answered here so the component only draws:
 *
 *   1. Should the modal open for this visit? (`welcomeGate`)
 *      A first visit to this nomination in this browser, or any arrival from a shared link
 *      (?ref= or utm_*), once per session. Never for someone who already voted (the progress
 *      banner is theirs), an admin, or a link that already opens something (?engage=, ?f=,
 *      ?from=, ?auth=, a #hash, a sign-in return that resumes a flow). ?welcome=1 forces it,
 *      ?welcome=2 forces it with DJ the Zeitgeist. Otherwise each visitor draws one of the
 *      two designs, half and half, and keeps it (`welcomeVariantFor`).
 *
 *   2. What does it say? (`buildWelcome`)
 *      Everything is read from data the page already holds. A count the page does not have is
 *      not shown, never shown as 0. An empty nomination is still an invitation: "you would be
 *      voter #1" is a real number. Kept short on purpose (Brian, 2026-09-28): the pairing, the
 *      numbers, what is happening, and four acts of one line each.
 */
import type { V3Activity } from "@/lib/podcast/v3Types";
import { activityVerb, relativeAgo } from "@/lib/nomination/championHubLogic";

// ── 1. The gate ───────────────────────────────────────────────────────────

export type WelcomeSource = "forced" | "ref" | "utm" | "first_visit";

type Query = Record<string, string | string[] | undefined>;

export interface WelcomeGateInput {
  query: Query;
  hash: string;
  hasVoted: boolean;
  isAdmin: boolean;
  /** This browser has seen the welcome for this nomination before (localStorage). */
  seenBefore: boolean;
  /** ...in this tab session (sessionStorage). */
  seenThisSession: boolean;
  /** A saved flow for this page is about to resume (sign-in return). */
  pendingFlow: boolean;
}

/** Params that already open a flow, a modal or a scroll target on landing. */
export const DEEP_LINK_PARAMS = ["engage", "f", "from", "auth", "boostpreview", "pledge"] as const;

function param(query: Query, key: string): string | null {
  const v = query[key];
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  return null;
}

/** ?welcome= values that force the modal open, and which design each one asks for. */
const FORCE_CLASSIC = ["1", "true"];
const FORCE_MASCOT = ["2", "mascot"];

/** ?welcome=1 or ?welcome=2 (and their aliases) open a welcome for review on any page. */
export function isForcedWelcome(query: Query): boolean {
  const forced = param(query, "welcome");
  return forced !== null && (FORCE_CLASSIC.includes(forced) || FORCE_MASCOT.includes(forced));
}

/** The landing already opens something (a flow, a scroll target, a resuming sign-in), so no welcome. */
export function landingOpensSomething(input: { query: Query; hash: string; pendingFlow: boolean }): boolean {
  if (DEEP_LINK_PARAMS.some((k) => param(input.query, k) !== null)) return true;
  if (input.hash && input.hash !== "#") return true;
  return input.pendingFlow;
}

export function welcomeGate(input: WelcomeGateInput): WelcomeSource | null {
  if (isForcedWelcome(input.query)) return "forced";
  if (input.isAdmin || input.hasVoted) return null;
  if (landingOpensSomething(input)) return null;

  if (param(input.query, "ref")) return input.seenThisSession ? null : "ref";
  if (Object.keys(input.query).some((k) => k.startsWith("utm_"))) return input.seenThisSession ? null : "utm";
  return input.seenBefore ? null : "first_visit";
}

/**
 * Two designs of the same modal: "classic" (the pairing marks on dark glass) and "mascot" (DJ
 * the Zeitgeist presents the pairing from his deck). Same model, same acts, same rules; only
 * the hero differs.
 *
 * Half of visitors see each (Brian, 2026-09-28). A visitor draws once, in this browser, and
 * keeps that design on every nomination after, so each welcome_view counts one person under
 * one design and the two can be compared on the `variant` property. ?welcome=2 forces the
 * mascot and ?welcome=1 the classic, for review, without touching the visitor's own draw.
 */
export type WelcomeVariant = "classic" | "mascot";

/** Where a visitor's draw is kept (localStorage, one value for every nomination). */
export const WELCOME_VARIANT_KEY = "dlogos:nom-welcome-variant";

function isVariant(v: string | null): v is WelcomeVariant {
  return v === "classic" || v === "mascot";
}

/**
 * The design for this welcome. `stored` is the visitor's earlier draw (or null), `roll` a
 * number in [0, 1) for a new draw. `remember` says the page should store the result: true
 * only for a fresh draw, never for a forced review.
 */
export function welcomeVariantFor(
  query: Query,
  stored: string | null,
  roll: number,
): { variant: WelcomeVariant; remember: boolean } {
  const forced = param(query, "welcome");
  if (forced !== null && FORCE_MASCOT.includes(forced)) return { variant: "mascot", remember: false };
  if (forced !== null && FORCE_CLASSIC.includes(forced)) return { variant: "classic", remember: false };
  if (isVariant(stored)) return { variant: stored, remember: false };
  return { variant: roll < 0.5 ? "classic" : "mascot", remember: true };
}

export function readWelcomeVariant(): string | null {
  try {
    return window.localStorage.getItem(WELCOME_VARIANT_KEY);
  } catch {
    return null;
  }
}

export function storeWelcomeVariant(variant: WelcomeVariant): void {
  try {
    window.localStorage.setItem(WELCOME_VARIANT_KEY, variant);
  } catch {
    /* private mode: the visitor draws again next time */
  }
}

const SEEN_PREFIX = "dlogos:nom-welcome-seen:";

export function welcomeSeenKey(podcastId: string, nomineeKey: string): string {
  return `${SEEN_PREFIX}${podcastId}:${nomineeKey.toLowerCase()}`;
}

export function readSeen(key: string): { before: boolean; session: boolean } {
  let before = false;
  let session = false;
  try {
    before = window.localStorage.getItem(key) !== null;
  } catch {
    /* private mode: treat as a first visit */
  }
  try {
    session = window.sessionStorage.getItem(key) !== null;
  } catch {
    /* same */
  }
  return { before, session };
}

export function markSeen(key: string, now: number): void {
  try {
    window.localStorage.setItem(key, String(now));
  } catch {
    /* ignore */
  }
  try {
    window.sessionStorage.setItem(key, String(now));
  } catch {
    /* ignore */
  }
}

// ── 2. The content ────────────────────────────────────────────────────────

/**
 * empty: nobody has voted yet. early: under EARLY_UNDER votes, a nomination still finding its
 * feet. active: an established one. The copy and the proof shown change with it.
 */
export type WelcomeStage = "empty" | "early" | "active";
export const EARLY_UNDER = 10;

/** Below this, a visit count reads as "nobody is here" and is left out rather than stated. */
export const VIEWS_FLOOR = 50;

export interface WelcomeInput {
  speakerName: string;
  speakerFirstName: string;
  podcastName: string;
  voteCount: number;
  milestone: number;
  questionsCount: number | null;
  topicsCount: number | null;
  /** The Topics & Questions section renders, so "ask" has somewhere to land. */
  askAvailable: boolean;
  activities: V3Activity[];
  pageViews: number | null;
  inviter: { name: string; avatarUrl: string | null } | null;
  nowMs: number;
}

export interface WelcomeActivityChip {
  id: string;
  name: string;
  avatarUrl: string | null;
  verb: string;
  ago: string;
  kind: "vote" | "ask" | "boost" | "pledge" | "other";
}

export interface WelcomeStat {
  /** guests, shows and fans belong to the podcast and speaker pages' welcomes (pageWelcomeLogic.ts). */
  key: "votes" | "spot" | "asked" | "views" | "guests" | "shows" | "fans";
  value: number;
  label: string;
  /** Numbers the eye should land on first render gold. */
  accent: "gold" | "violet" | "plain";
}

export interface WelcomeAct {
  /** nominate and board belong to the podcast and speaker pages' welcomes (pageWelcomeLogic.ts). */
  id: "vote" | "ask" | "voice" | "share" | "nominate" | "board";
  title: string;
  /** One sentence of 6 to 8 words, so every act reads on one line. */
  why: string;
}

export interface WelcomeModel {
  stage: WelcomeStage;
  /** "Maya invited you" on a shared link that names its sender; otherwise nothing above the title. */
  inviterLine: string | null;
  sub: string;
  /** The badge at the top: "Trending" or "Rising" by the vote count, none before the first vote. */
  heat: WelcomeHeat | null;
  /** The plain pill shown in the badge's place before the first vote ("Open nomination"). */
  openLabel: string;
  stats: WelcomeStat[];
  /** How far the votes are toward the next goal, for the bar in the votes tile (0 = no goal). */
  goalPct: number;
  chips: WelcomeActivityChip[];
  acts: WelcomeAct[];
  /**
   * What DJ the Zeitgeist says in the mascot design: the count as it stands and what one more
   * vote makes it. Only numbers the page holds, so the character never claims more than it.
   */
  mascotLine: string;
}

export function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

/** "1 vote", "1,234 votes": a count with the noun that agrees with it. */
export function plural(n: number, one: string, many: string): string {
  return `${fmt(n)} ${n === 1 ? one : many}`;
}

/**
 * A timestamp, or NaN. Only an ISO date counts: a display label such as "Sep 28" also parses
 * (as a day in 2001), which would read as "25y ago".
 */
function timeOf(a: V3Activity): number {
  if (!/^\d{4}-\d{2}-\d{2}/.test(a.createdAt ?? "")) return NaN;
  const t = Date.parse(a.createdAt);
  return Number.isFinite(t) ? t : NaN;
}

function chipKind(a: V3Activity): WelcomeActivityChip["kind"] {
  if (a.boosted) return "boost";
  if (a.type === "pledge") return "pledge";
  if (a.type === "vote") return "vote";
  if (a.type === "question" || a.type === "topic") return "ask";
  return "other";
}

/** The activity strip: dated activity only, newest first, at most 14 chips. */
export function welcomeChips(activities: V3Activity[], nowMs: number): WelcomeActivityChip[] {
  return activities
    .filter((a) => Number.isFinite(timeOf(a)))
    .sort((a, b) => timeOf(b) - timeOf(a))
    .slice(0, 14)
    .map((a) => ({
      id: a.id,
      name: a.actor?.name || "A supporter",
      avatarUrl: a.actor?.avatar || null,
      verb: activityVerb(a),
      ago: relativeAgo(timeOf(a), nowMs),
      kind: chipKind(a),
    }));
}

/**
 * Chips in one copy of the activity strip. The strip slides by one copy, so a copy narrower than
 * the modal (680px wide) leaves an empty stretch before the loop comes round. The narrowest chip
 * is about 140px, so 8 cover the modal with room to spare.
 */
export const MARQUEE_MIN_CHIPS = 8;

/** The strip's loop: the chips, repeated whole until one copy fills the modal. */
export function marqueeLoop(chips: WelcomeActivityChip[]): WelcomeActivityChip[] {
  if (chips.length === 0) return [];
  const times = Math.ceil(MARQUEE_MIN_CHIPS / chips.length);
  return Array.from({ length: times }, () => chips).flat();
}

export function welcomeStageFor(voteCount: number): WelcomeStage {
  const votes = Math.max(0, voteCount);
  return votes === 0 ? "empty" : votes < EARLY_UNDER ? "early" : "active";
}

/**
 * The badge at the top of the modal (Brian, 2026-09-28): "Trending" once a nomination is
 * established, "Rising" while it has only a few votes, nothing before the first vote. It follows
 * the stage, so the badge, the copy and the proof all change at the same count. It reads the
 * vote count only, not how recent the last activity was.
 */
export type WelcomeHeat = "trending" | "rising";

export function welcomeHeatFor(stage: WelcomeStage): WelcomeHeat | null {
  return stage === "active" ? "trending" : stage === "early" ? "rising" : null;
}

/**
 * The four ways in. Titles name the act; each line says what it does in 6 to 8 words, short
 * enough (35 characters) to sit on one line in the two-column cards on a laptop.
 */
export function welcomeActs(firstName: string, askAvailable: boolean): WelcomeAct[] {
  const acts: WelcomeAct[] = [
    { id: "vote", title: `Vote for ${firstName}`, why: "Each vote moves this up the board." },
    { id: "ask", title: "Ask a thoughtful question", why: "Fans upvote what they want asked." },
    { id: "voice", title: "Say why it matters", why: "Your reason shows with your vote." },
    { id: "share", title: "Bring others in", why: "Each share can bring in more votes." },
  ];
  return askAvailable ? acts : acts.filter((a) => a.id !== "ask");
}

export function buildWelcome(input: WelcomeInput): WelcomeModel {
  const votes = Math.max(0, input.voteCount);
  const stage = welcomeStageFor(votes);
  const yourNumber = votes + 1;
  const toGoal = Math.max(0, input.milestone - votes);
  const goalPct = input.milestone > 0 ? Math.max(3, Math.min(100, Math.round((votes / input.milestone) * 100))) : 0;

  const chips = welcomeChips(input.activities, input.nowMs);

  const asked =
    !input.askAvailable || (input.questionsCount === null && input.topicsCount === null)
      ? null
      : (input.questionsCount ?? 0) + (input.topicsCount ?? 0);

  const stats: WelcomeStat[] = [];
  if (votes > 0) stats.push({ key: "votes", value: votes, label: votes === 1 ? "vote" : "votes", accent: "gold" });
  stats.push({ key: "spot", value: yourNumber, label: "your spot", accent: "violet" });
  if (asked !== null && asked > 0) {
    stats.push({ key: "asked", value: asked, label: asked === 1 ? "question or topic" : "questions and topics", accent: "plain" });
  } else if (input.pageViews && input.pageViews >= VIEWS_FLOOR) {
    stats.push({ key: "views", value: input.pageViews, label: input.pageViews === 1 ? "visit" : "visits", accent: "plain" });
  }

  const first = input.speakerFirstName || input.speakerName;

  const sub =
    stage === "active"
      ? `${plural(votes, "person has", "people have")} voted to make it happen. Add your vote, shape what gets asked, and bring others in.`
      : stage === "early"
        ? `${plural(votes, "person is", "people are")} in. ${fmt(toGoal)} more ${toGoal === 1 ? "vote reaches" : "votes reach"} the next goal of ${fmt(input.milestone)}.`
        : `Your vote starts it. Then ask the question you want ${first} asked and bring others in.`;

  // An inviter is a voter too (their invite code comes from their own signature), so they are
  // named as one of the count.
  const mascotLine =
    votes === 0
      ? "Your vote would be #1. Start this one."
      : input.inviter && votes > 1
        ? `${input.inviter.name} and ${plural(votes - 1, "other", "others")} want this one. Make it ${fmt(yourNumber)}.`
        : input.inviter
          ? `${input.inviter.name} wants this one. Make it ${fmt(yourNumber)}.`
          : `${plural(votes, "person wants", "people want")} this one. Make it ${fmt(yourNumber)}.`;

  return {
    stage,
    inviterLine: input.inviter ? `${input.inviter.name} invited you` : null,
    sub,
    heat: welcomeHeatFor(stage),
    openLabel: "Open nomination",
    stats,
    goalPct,
    chips,
    acts: welcomeActs(first, input.askAvailable),
    mascotLine,
  };
}
