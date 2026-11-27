import type { PledgeStats } from "@/interfaces/pledge";

/**
 * The one sentence pledge totals contribute to a nomination page's bot-only SEO
 * description (meta/og/twitter description) — never rendered in the page body.
 * The interactive Pledges UI stays gated behind usePledgingUiEnabled regardless
 * of this; a search engine or link-preview bot reading real, already-banked
 * totals is a separate concern from what a visitor sees.
 *
 * Extracted as a pure function (mirrors derivePrivacyFigures in
 * useNominationPledgeData.ts) so the phrasing/pluralization is unit-testable
 * without mocking Supabase.
 *
 * Returns "" when there are zero backers so far — an indexed "$0 pledged by 0
 * backers" is noise, not information.
 */
export function buildPledgeSeoSentence(
  stats: Pick<PledgeStats, "pledge_count" | "total_amount_cents" | "unique_backers"> | undefined
): string {
  const pledgeCount = Number(stats?.pledge_count ?? 0);
  if (pledgeCount <= 0) return "";

  const totalDollars = (Number(stats?.total_amount_cents ?? 0) / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  const backers = Number(stats?.unique_backers ?? 0);

  return ` ${totalDollars} has been pledged by ${backers.toLocaleString()} backer${
    backers === 1 ? "" : "s"
  } so far.`;
}
