import type { Backer, LadderPosition, Milestone, PledgeReceipt } from "./types";

/**
 * Pure pot math — milestone ladder resolution, leaderboard insertion,
 * money formatting. No React, no data: unit-tested in isolation
 * (__tests__/potLogic.test.ts), same split as match's deckLogic.ts.
 */

/** Matches the real pledge fee (lib/pledging/shared.ts uses 5%). */
export const PLATFORM_FEE_RATE = 0.05;

interface FormatUsdOptions {
  /** "$104.5K" instead of "$104,500" — for tight context strips. */
  compact?: boolean;
}

export function formatUsd(cents: number, options: FormatUsdOptions = {}): string {
  const dollars = cents / 100;
  if (options.compact && dollars >= 1_000) {
    const thousands = dollars / 1_000;
    const rendered = Number.isInteger(thousands) ? String(thousands) : thousands.toFixed(1);
    return `$${rendered.replace(/\.0$/, "")}K`;
  }
  const wholeDollars = cents % 100 === 0;
  return dollars.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: wholeDollars ? 0 : 2,
    maximumFractionDigits: wholeDollars ? 0 : 2,
  });
}

/**
 * Where a total sits on the ladder. Progress is measured WITHIN the current
 * rung (previous threshold → next threshold), so the bar always has motion
 * left in it — a pot at $27K reads 43% of the way to $50K, not 27% of $100K.
 */
export function resolveLadder(totalCents: number, milestones: Milestone[]): LadderPosition {
  let current: Milestone | null = null;
  let next: Milestone | null = null;
  for (const milestone of milestones) {
    if (totalCents >= milestone.thresholdCents) {
      current = milestone;
    } else {
      next = milestone;
      break;
    }
  }
  if (!next) return { current, next: null, progressPct: 100 };
  const floor = current?.thresholdCents ?? 0;
  const span = next.thresholdCents - floor;
  const progressPct = Math.round(((totalCents - floor) / span) * 100);
  return { current, next, progressPct: Math.min(100, Math.max(0, progressPct)) };
}

/**
 * Insert a pledge into the leaderboard. Rank is by amount descending; ties go
 * to the earlier pledge (you don't displace someone by matching them).
 */
export function insertPledge(
  board: Backer[],
  pledge: Backer
): { backers: Backer[]; rank: number } {
  const backers = [...board, pledge].sort((a, b) => {
    if (b.amountCents !== a.amountCents) return b.amountCents - a.amountCents;
    return a.pledgedAt < b.pledgedAt ? -1 : 1;
  });
  return { backers, rank: backers.findIndex((b) => b.id === pledge.id) + 1 };
}

/** Every rung a single pledge pushed the pot across (usually 0 or 1, whales cross several). */
export function crossedMilestones(
  prevTotalCents: number,
  newTotalCents: number,
  milestones: Milestone[]
): Milestone[] {
  return milestones.filter(
    (m) => prevTotalCents < m.thresholdCents && newTotalCents >= m.thresholdCents
  );
}

export function receiptFor(
  amountCents: number,
  rank: number,
  newTotalCents: number,
  crossed: Milestone[]
): PledgeReceipt {
  const feeCents = Math.round(amountCents * PLATFORM_FEE_RATE);
  return {
    amountCents,
    feeCents,
    releasedCents: amountCents - feeCents,
    rank,
    newTotalCents,
    crossed,
  };
}
