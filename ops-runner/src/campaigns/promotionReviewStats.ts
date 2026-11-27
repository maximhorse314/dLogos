// Gathers the informational stats shown to admins when a Lite campaign's milestone
// completes and Airtable Lifecycle flips to "Promotion Pending" (see
// docs/features/campaign-ops/architecture.md "Tiers: Lite → Simple"). These are JUDGING CRITERIA,
// not a hard gate — nothing here blocks or auto-decides promotion; an admin reads this
// and clicks Approve/Reject themselves.
//
// Deliberately narrow: only stats that are ACTUALLY computable today are included.
// Host/show onboard status and PostHog traffic data are surfaced as "not tracked" rather
// than invented — see the module docstring on formatPromotionReviewMessage.

import { callService } from "@/lib/services/callService";
import { getNominationCounts } from "@/services/nominations";
import { getAirtableClient, findRecords } from "../services/airtable";
import type { CampaignVars } from "./types";

export interface PromotionReviewStats {
  verifiedVotes: number;
  catalystsAgreed: number;
}

/** Same count the nomination page itself shows as "Verified Votes" — every row in
 *  nomination_signatures for this podcast+guest IS a verified vote (verification happens
 *  at signup, via email OTP or OAuth; there is no separate "verified" flag to filter on). */
export async function countVerifiedVotes(podcastId: string, profileId: string): Promise<number> {
  const { data } = await callService(getNominationCounts, { podcastId, nomineeProfileId: profileId });
  return data.signatureCount;
}

/** OUTREACH_LOG rows linked to this nomination with Success checked. `FIND(...,
 *  ARRAYJOIN(...))` is the standard Airtable idiom for "does this linked-record field
 *  contain record X" — there's no direct equality operator for multipleRecordLinks. */
export async function countCatalystsAgreed(nominationRecordId: string): Promise<number> {
  const airtable = getAirtableClient();
  const formula = `AND(FIND("${nominationRecordId}", ARRAYJOIN({Nomination})), {Success})`;
  const records = await findRecords(airtable, { table: "OUTREACH_LOG", filterByFormula: formula });
  return records.length;
}

export async function gatherPromotionReviewStats(
  podcastId: string,
  profileId: string,
  nominationRecordId: string,
): Promise<PromotionReviewStats> {
  const [verifiedVotes, catalystsAgreed] = await Promise.all([
    countVerifiedVotes(podcastId, profileId),
    countCatalystsAgreed(nominationRecordId),
  ]);
  return { verifiedVotes, catalystsAgreed };
}

/**
 * The full Slack mrkdwn text an Airtable automation posts verbatim — formatting lives
 * here (in ops-runner, testable and versioned) rather than in the Airtable script, which
 * just relays whatever this returns. "Host/show team onboard" has no automated source
 * today (nothing tracks it) and PostHog traffic data isn't available at Lite time (the
 * campaign's dashboard doesn't exist until promotion) — both are stated as gaps rather
 * than guessed at, matching this codebase's "no silent success" rule.
 */
export function formatPromotionReviewMessage(vars: CampaignVars, stats: PromotionReviewStats): string {
  const lines = [
    `*${vars.campaignName}* — Lite milestone complete.`,
    "Judging criteria (informational — not a hard gate, can change):",
    `• Verified votes: *${stats.verifiedVotes}*`,
    `• Catalysts agreed to push: *${stats.catalystsAgreed}*`,
    "• Host/show team onboard: _not tracked automatically — confirm manually_",
    "• PostHog traffic: _not available yet — the campaign dashboard is created on promotion_",
  ];
  if (vars.nominationPageUrl) lines.push(`• Nomination page: <${vars.nominationPageUrl}|link>`);
  if (vars.podcastPageUrl) lines.push(`• Podcast page: <${vars.podcastPageUrl}|link>`);
  if (vars.guestPageUrl) lines.push(`• Guest page: <${vars.guestPageUrl}|link>`);
  if (vars.airtableRecordUrl) lines.push(`• Airtable record: <${vars.airtableRecordUrl}|open>`);
  return lines.join("\n");
}
