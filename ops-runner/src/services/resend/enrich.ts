// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { PROP, deriveSupporterType } from "@/constants/resend";
import type { ResendDeps } from "./types";
import { NO_SUPPORTER_FACTS, readSupporterFacts, type SupporterFacts } from "./supporterFacts";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface SupporterContactProfile {
  firstName?: string;
  lastName?: string;
  properties: Record<string, string | number>;
}

const s = (v: unknown): string => (v == null ? "" : String(v));

/** The full Resend property snapshot for a contact (supporterFacts.ts). Used by
 *  EVERY event so each contact carries all properties, regardless of trigger. * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function buildSupporterResendContactProperties(
  input: { email: string; profileId?: string | null },
  deps: ResendDeps
): Promise<SupporterContactProfile> {
  // A marketing property must not be able to fail the event: the enrichment's real job is the contact
  // upsert, so an unreadable snapshot degrades to the properties' own fallbacks (as the RPC's did).
  let row: SupporterFacts;
  try {
    row = await readSupporterFacts(deps.db, { email: input.email, profileId: input.profileId ?? null });
  } catch (err) {
    console.error("[resend enrich] could not read the supporter's facts", { profileId: input.profileId ?? null, err });
    row = NO_SUPPORTER_FACTS;
  }

  const counts = {
    totalVotes: row.total_votes,
    totalBoosts: row.total_boosts,
    totalComments: row.total_comments,
    totalQuestions: row.total_questions,
    totalTopics: row.total_topics_suggested,
    totalShares: row.total_shares,
  };

  return {
    firstName: row.first_name ?? undefined,
    lastName: row.last_name ?? undefined,
    properties: {
      [PROP.DISPLAY_NAME]: s(row.display_name),
      [PROP.USER_ID]: s(row.user_id),
      [PROP.SUPPORTER_TYPE]: deriveSupporterType(counts),
      [PROP.FIRST_CAMPAIGN_SUPPORTED]: s(row.first_campaign_supported),
      [PROP.LAST_CAMPAIGN_SUPPORTED]: s(row.last_campaign_supported),
      [PROP.LAST_GUEST_SUPPORTED]: s(row.last_guest_supported),
      [PROP.LAST_PODCAST_SUPPORTED]: s(row.last_podcast_supported),
      [PROP.LAST_ACTIVITY_AT]: s(row.last_activity_at),
      [PROP.TOTAL_VOTES]: counts.totalVotes,
      [PROP.TOTAL_BOOSTS]: counts.totalBoosts,
      [PROP.TOTAL_SHARES]: counts.totalShares,
      [PROP.TOTAL_COMMENTS]: counts.totalComments,
      [PROP.TOTAL_QUESTIONS]: counts.totalQuestions,
      [PROP.TOTAL_TOPICS_SUGGESTED]: counts.totalTopics,
      [PROP.TOTAL_PLEDGES]: row.total_pledges,
    },
  };
}
