import type { EpisodeRow, FanRow, Milestone, PageSection } from "./types";

/**
 * Pure studio math — fan scoring, CSV export, milestone ladder resolution,
 * template rendering, section reordering. No React, no DOM, no data imports:
 * unit-tested in isolation (__tests__/studioLogic.test.ts), the same split as
 * the pledge prototype's potLogic.ts and match's deckLogic.ts.
 */

/**
 * Locale is PINNED. An unpinned toLocaleString renders differently on the
 * server than in the browser (the Node default is not the visitor's), which
 * surfaces as a hydration mismatch rather than as a formatting bug.
 */
const LOCALE = "en-US";

export function formatCount(n: number): string {
  return n.toLocaleString(LOCALE);
}

/** "$1,250" for whole dollars, "$12.50" once there are stray cents. */
export function formatUsd(cents: number): string {
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString(LOCALE, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

/**
 * The leaderboard's composite. Weights encode what the host actually cares
 * about: bringing other people in (referrals) outranks showing up yourself
 * (votes), and money counts at face value — a dollar is a point.
 */
export function fanScore(f: FanRow): number {
  return (
    f.votes * 10 +
    f.topics * 15 +
    f.comments * 5 +
    f.shares * 8 +
    f.referrals * 25 +
    f.boostsCents / 100 +
    f.pledgesCents / 100
  );
}

/**
 * Score descending. The id tie-break is load-bearing, not cosmetic: without
 * it, two equal-scoring fans swap places on any unrelated re-render because
 * Array.sort is only stable per-engine-per-input.
 */
export function rankFans(fans: FanRow[]): FanRow[] {
  return [...fans].sort((a, b) => {
    const diff = fanScore(b) - fanScore(a);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}

const CSV_HEADER =
  "name,handle,email,votes,topics,comments,shares,referrals,boosts_usd,pledges_usd,score";

/** Quote only when needed, doubling any inner quote (RFC 4180 style). */
function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Plain decimal dollars — a "$1,250" cell would break every spreadsheet's sum. */
function usdPlain(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function fansToCsv(fans: FanRow[]): string {
  const lines = fans.map((f) => {
    // Aggregate rows stand for many people, so they carry no identity to
    // export — masking here means the export cannot leak what the UI hides.
    const name = f.isAnonymous ? "Anonymous supporter" : f.name;
    const handle = f.isAnonymous ? "" : f.handle ?? "";
    const email = f.isAnonymous ? "" : f.email;
    return [
      csvCell(name),
      csvCell(handle),
      csvCell(email),
      String(f.votes),
      String(f.topics),
      String(f.comments),
      String(f.shares),
      String(f.referrals),
      usdPlain(f.boostsCents),
      usdPlain(f.pledgesCents),
      String(fanScore(f)),
    ].join(",");
  });
  return [CSV_HEADER, ...lines].join("\n");
}

export interface MilestoneProgress {
  current: Milestone | null;
  next: Milestone | null;
  pctToNext: number;
}

/**
 * Where a total sits on the ladder. Progress is measured WITHIN the current
 * rung (previous threshold → next threshold) rather than from zero, so the
 * bar always has motion left in it and each rung feels reachable.
 */
export function milestoneProgress(potCents: number, milestones: Milestone[]): MilestoneProgress {
  if (milestones.length === 0) return { current: null, next: null, pctToNext: 0 };

  const ladder = [...milestones].sort((a, b) => a.thresholdCents - b.thresholdCents);
  let current: Milestone | null = null;
  let next: Milestone | null = null;
  for (const rung of ladder) {
    if (potCents >= rung.thresholdCents) current = rung;
    else {
      next = rung;
      break;
    }
  }
  if (!next) return { current, next: null, pctToNext: 100 };

  const floor = current?.thresholdCents ?? 0;
  const span = next.thresholdCents - floor;
  const pct = span <= 0 ? 100 : Math.round(((potCents - floor) / span) * 100);
  return { current, next, pctToNext: Math.min(100, Math.max(0, pct)) };
}

/**
 * {{token}} substitution. An unknown token is left literal on purpose — a
 * silently blanked token would ship a message with a hole in it, which is
 * worse than one the host can see and fix.
 */
export function renderTemplate(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : whole
  );
}

/** Immutable reorder; a move off either end is a no-op, not a wrap-around. */
export function moveSection(sections: PageSection[], id: string, dir: -1 | 1): PageSection[] {
  const from = sections.findIndex((s) => s.id === id);
  if (from === -1) return sections;
  const to = from + dir;
  if (to < 0 || to >= sections.length) return sections;

  const next = [...sections];
  const moved = next[from];
  const displaced = next[to];
  if (!moved || !displaced) return sections;
  next[from] = displaced;
  next[to] = moved;
  return next;
}

/**
 * Hot enough that leaving a question unanswered is a missed episode. Scaled to
 * this show's audience: at ~4.2k fans the busiest question carries 310 upvotes,
 * so a bar in the low hundreds flags the three worth answering. Set it much
 * lower and every open question qualifies, which would make "Needs attention"
 * mean nothing; set it above 310 and the row can never appear at all.
 *
 * It lives here rather than in the tab that renders it so the arithmetic suite
 * can check it against the seeded topics without importing React.
 */
export const HOT_TOPIC_UPVOTES = 150;

export function deltaDirection(delta: number): "up" | "down" | "flat" {
  if (delta > 0) return "up";
  if (delta < 0) return "down";
  return "flat";
}

/**
 * The partnership journey. Not a progress bar over a task list — these are
 * outcomes a show reaches, in order, and a founding partner is somewhere on
 * it from day one.
 */
export type JourneyStage =
  | "joined" | "page_live" | "first_campaign" | "first_episode" | "impact_released";

export const JOURNEY_STAGES: JourneyStage[] = [
  "joined", "page_live", "first_campaign", "first_episode", "impact_released",
];

export interface JourneySignals {
  pageCustomized: boolean;
  hasContactedGuest: boolean;
  hasAppearedGuest: boolean;
  releasedCents: number;
}

/**
 * The FURTHEST node reached, not the first gap. Checked in reverse so a show
 * that released money without ever ticking the page-setup box still reads as
 * "Impact released" — stalling the band on a skipped early step would tell the
 * host they haven't done something they demonstrably have.
 */
export function deriveJourneyStage(s: JourneySignals): JourneyStage {
  if (s.releasedCents > 0) return "impact_released";
  if (s.hasAppearedGuest) return "first_episode";
  if (s.hasContactedGuest) return "first_campaign";
  if (s.pageCustomized) return "page_live";
  return "joined";
}


/**
 * Display order for the episode list: the pinned episode first, everything
 * else in its existing (reverse-chronological) order.
 *
 * Filter-then-concat rather than a comparator: Array.sort is only stable
 * per-engine-per-input, and a list that silently reshuffled on an unrelated
 * state change would look like a bug in whatever the host just clicked. An
 * unknown id is a no-op, so a stale pin can never drop rows.
 */
export function sortEpisodesForDisplay(episodes: EpisodeRow[], pinnedId: string | null): EpisodeRow[] {
  if (!pinnedId) return [...episodes];
  const pinned = episodes.find((e) => e.id === pinnedId);
  if (!pinned) return [...episodes];
  return [pinned, ...episodes.filter((e) => e.id !== pinnedId)];
}
