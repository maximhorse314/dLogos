import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { pledgeMilestoneCents } from "@/lib/share-templates/pledge/pledgeCopy";

/**
 * WHICH NUMBER LEADS THE SIGN CARD.
 *
 * Once pledging is live for a nomination, pledged dollars lead and votes drop to the
 * sub-line: money is the stronger signal and the one the bar should pull toward. The goal
 * is the app's one dollar ladder (`pledgeMilestoneCents`, shared with the Pledges section
 * and the pledge share cards), so the card and the section never name different goals.
 *
 * Unknown totals keep the vote-led card. A missing stats row is not a zero, and the card
 * must not print "$0 pledged" for a read that failed. Nor for a real zero (Brian,
 * 2026-10-08): until the first dollar is pledged, the votes and their bar lead; the
 * Pledge button below already invites the first pledge.
 */
export type RailHeadline =
  | { kind: "votes"; count: number; goal: number }
  | { kind: "pledges"; totalCents: number; goalCents: number; backers: number; votes: number };

/** Bigints arrive from the RPC as strings; anything unreadable is zero, never NaN. */
function whole(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function railHeadline({
  pledgeReady,
  pledgeStats,
  signatureCount,
}: {
  pledgeReady: boolean;
  pledgeStats: Record<string, unknown> | null | undefined;
  signatureCount: number;
}): RailHeadline {
  if (!pledgeReady || !pledgeStats) {
    return { kind: "votes", count: signatureCount, goal: getFOMOMilestone(signatureCount) };
  }
  const totalCents = whole(pledgeStats.total_amount_cents);
  if (totalCents === 0) {
    return { kind: "votes", count: signatureCount, goal: getFOMOMilestone(signatureCount) };
  }
  return {
    kind: "pledges",
    totalCents,
    goalCents: pledgeMilestoneCents(totalCents),
    backers: whole(pledgeStats.unique_backers),
    votes: signatureCount,
  };
}
