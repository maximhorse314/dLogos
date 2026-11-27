/**
 * THE PODCAST AND SPEAKER PAGES' WELCOME, pure and tested (Brian, 2026-09-28).
 *
 * The nomination welcome (welcomeLogic.ts) on two more pages. A podcast page asks the
 * newcomer to pick a guest for the show; a speaker page asks them to pick a show for the
 * speaker. The half they pick is drawn as a "?" in the modal.
 *
 *   1. When (`pageWelcomeGate`): once on the first podcast page and once on the first speaker
 *      page this browser opens, a shared or campaign link included (Brian's call: these pages
 *      are browsed in runs, and one welcome per kind explains the kind). Never for an admin,
 *      someone who follows the show or speaker (or owns the speaker page), or a link that
 *      already opens something. ?welcome=1 / ?welcome=2 force it for review, as on nominations.
 *
 *   2. What (`buildPodcastWelcome`, `buildSpeakerWelcome`): the page's own numbers only. A
 *      count the page does not have is left out, never shown as 0, and the copy never says
 *      "nobody" unless the count is known to be zero.
 */
import type { V3Activity } from "@/lib/podcast/v3Types";
import {
  fmt,
  isForcedWelcome,
  landingOpensSomething,
  plural,
  welcomeChips,
  welcomeHeatFor,
  welcomeStageFor,
  type WelcomeAct,
  type WelcomeModel,
  type WelcomeSource,
  type WelcomeStat,
} from "./welcomeLogic";

export type PageWelcomeKind = "podcast" | "speaker";

/** One key per kind, not per page: a browser sees each kind's welcome once (localStorage). */
export const PAGE_WELCOME_SEEN_KEY: Record<PageWelcomeKind, string> = {
  podcast: "dlogos:podcast-welcome-seen",
  speaker: "dlogos:speaker-welcome-seen",
};

type Query = Record<string, string | string[] | undefined>;

export interface PageWelcomeGateInput {
  query: Query;
  hash: string;
  isAdmin: boolean;
  /** Follows this show or speaker, or owns this speaker page: they know the page already. */
  isInvolved: boolean;
  /** This browser has seen the welcome on a page of this kind before. */
  seenBefore: boolean;
  /** A saved flow for this page is about to resume (sign-in return). */
  pendingFlow: boolean;
}

export function pageWelcomeGate(input: PageWelcomeGateInput): WelcomeSource | null {
  if (isForcedWelcome(input.query)) return "forced";
  if (input.isAdmin || input.isInvolved) return null;
  if (landingOpensSomething(input)) return null;
  return input.seenBefore ? null : "first_visit";
}

// ── Shared pieces ─────────────────────────────────────────────────────────

const ASK_ACT: WelcomeAct = { id: "ask", title: "Ask a thoughtful question", why: "Fans upvote what they want asked." };
const SHARE_ACT: WelcomeAct = { id: "share", title: "Bring others in", why: "Each share can bring in more votes." };

/** A known count above zero, or null (unknown and zero are both left out of the tiles). */
function shown(n: number | null): number | null {
  return n !== null && n > 0 ? n : null;
}

function statsFrom(entries: Array<WelcomeStat | null>): WelcomeStat[] {
  return entries.filter((s): s is WelcomeStat => s !== null);
}

// ── Podcast page ──────────────────────────────────────────────────────────

export interface PodcastWelcomeInput {
  podcastName: string;
  /** Votes across the show's nominations, or null when the page does not have the count. */
  voteCount: number | null;
  /** Guests nominated for the show, or null when unknown. */
  guestCount: number | null;
  /** Questions and topics asked, or null when unknown. */
  askedCount: number | null;
  /** The Topics & Questions section renders, so "ask" has somewhere to land. */
  askAvailable: boolean;
  /** The guest board renders, so "vote on the board" has somewhere to land. */
  boardAvailable: boolean;
  activities: V3Activity[];
  nowMs: number;
}

export function buildPodcastWelcome(input: PodcastWelcomeInput): WelcomeModel {
  const votes = input.voteCount;
  const guests = input.guestCount;
  const stage = welcomeStageFor(votes ?? 0);
  const knownEmpty = votes === 0;

  const tally =
    votes !== null && votes > 0
      ? `${plural(votes, "vote", "votes")}${guests !== null && guests > 0 ? ` on ${plural(guests, "guest", "guests")}` : ""} so far`
      : null;

  const sub = tally
    ? `${tally}. Add your vote, or nominate someone new.`
    : knownEmpty
      ? "Nobody has nominated a guest yet. Yours would be the first."
      : "Vote for a guest, or nominate someone new.";

  const mascotLine = tally ? `${tally}. Add yours.` : knownEmpty ? "No guest yet. Name the first one." : "Name the guest you want to hear.";

  const asked = input.askAvailable ? shown(input.askedCount) : null;
  const stats = statsFrom([
    shown(votes) !== null ? { key: "votes", value: votes as number, label: votes === 1 ? "vote" : "votes", accent: "gold" } : null,
    shown(guests) !== null ? { key: "guests", value: guests as number, label: guests === 1 ? "guest nominated" : "guests nominated", accent: "violet" } : null,
    asked !== null ? { key: "asked", value: asked, label: asked === 1 ? "question or topic" : "questions and topics", accent: "plain" } : null,
  ]);

  const acts: WelcomeAct[] = [
    { id: "nominate", title: "Nominate a guest", why: "Name the person you want to hear." },
    ...(input.boardAvailable && shown(guests) !== null
      ? [{ id: "board", title: "Vote on the board", why: "Back a guest already in the race." } as WelcomeAct]
      : []),
    ...(input.askAvailable ? [ASK_ACT] : []),
    SHARE_ACT,
  ];

  return {
    stage,
    inviterLine: null,
    sub,
    heat: votes === null ? null : welcomeHeatFor(stage),
    openLabel: "Taking nominations",
    stats,
    goalPct: 0,
    chips: welcomeChips(input.activities, input.nowMs),
    acts,
    mascotLine,
  };
}

// ── Speaker page ──────────────────────────────────────────────────────────

export interface SpeakerWelcomeInput {
  speakerName: string;
  speakerFirstName: string;
  /** Votes for this speaker across every show, or null when unknown. */
  voteCount: number | null;
  /** Shows this speaker is nominated for, or null when unknown. */
  showCount: number | null;
  /** Distinct people who voted for this speaker, or null when unknown. */
  fanCount: number | null;
  askAvailable: boolean;
  /** The speaker's show board renders, so "back a show" has somewhere to land. */
  boardAvailable: boolean;
  activities: V3Activity[];
  nowMs: number;
}

export function buildSpeakerWelcome(input: SpeakerWelcomeInput): WelcomeModel {
  const first = input.speakerFirstName || input.speakerName;
  const votes = input.voteCount;
  const shows = input.showCount;
  const fans = input.fanCount;
  const stage = welcomeStageFor(votes ?? 0);
  const knownEmpty = votes === 0;

  const sub =
    votes !== null && votes > 0
      ? `Fans have cast ${plural(votes, "vote", "votes")} ${shows !== null && shows > 0 ? `to get ${first} on ${plural(shows, "show", "shows")}` : `for ${first}`}. Add yours, or pick a new show.`
      : knownEmpty
        ? `Nobody has nominated ${first} for a show yet. Yours would be the first.`
        : `Vote to get ${first} on the shows you want.`;

  // People, not votes: one fan can back the same speaker on several shows.
  const mascotLine =
    fans !== null && fans > 0
      ? `${plural(fans, "person wants", "people want")} ${first} on a show. Make it ${fmt(fans + 1)}.`
      : votes !== null && votes > 0
        ? `${plural(votes, "vote", "votes")} so far for ${first}. Add yours.`
        : knownEmpty
          ? `Nobody has asked for ${first} yet. Be the first.`
          : `Pick a show for ${first}.`;

  const stats = statsFrom([
    shown(votes) !== null ? { key: "votes", value: votes as number, label: votes === 1 ? "vote" : "votes", accent: "gold" } : null,
    shown(shows) !== null ? { key: "shows", value: shows as number, label: shows === 1 ? "show" : "shows", accent: "violet" } : null,
    shown(fans) !== null ? { key: "fans", value: fans as number, label: fans === 1 ? "fan" : "fans", accent: "plain" } : null,
  ]);

  const acts: WelcomeAct[] = [
    { id: "vote", title: `Vote for ${first}`, why: "Pick a show and cast your vote." },
    ...(input.boardAvailable && shown(shows) !== null
      ? [{ id: "board", title: "Back a show in the race", why: "Each vote moves a show up." } as WelcomeAct]
      : []),
    ...(input.askAvailable ? [ASK_ACT] : []),
    SHARE_ACT,
  ];

  return {
    stage,
    inviterLine: null,
    sub,
    heat: votes === null ? null : welcomeHeatFor(stage),
    openLabel: "Open to nominations",
    stats,
    goalPct: 0,
    chips: welcomeChips(input.activities, input.nowMs),
    acts,
    mascotLine,
  };
}
