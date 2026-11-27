// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export type PropertyType = "string" | "number";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface PropertyDef {
  key: string;
  type: PropertyType;
  fallbackValue?: string | number | null;
}

/**
 * Canonical property keys — import these, never inline the string.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const PROP = {
  DISPLAY_NAME: "display_name",
  USER_ID: "user_id",
  SUPPORTER_TYPE: "supporter_type",
  FIRST_CAMPAIGN_SUPPORTED: "first_campaign_supported",
  LAST_CAMPAIGN_SUPPORTED: "last_campaign_supported",
  LAST_GUEST_SUPPORTED: "last_guest_supported",
  LAST_PODCAST_SUPPORTED: "last_podcast_supported",
  LAST_ACTIVITY_AT: "last_activity_at",
  TOTAL_VOTES: "total_votes",
  TOTAL_BOOSTS: "total_boosts",
  TOTAL_SHARES: "total_shares",
  TOTAL_COMMENTS: "total_comments",
  TOTAL_QUESTIONS: "total_questions",
  TOTAL_TOPICS_SUGGESTED: "total_topics_suggested",
  TOTAL_PLEDGES: "total_pledges",
} as const;

/** Full catalog (Phase 2 provisions all of these). `email`/`first_name`/`last_name`
 *  are built-in Resend contact fields, NOT custom properties, so they are not here. * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const CONTACT_PROPERTIES: PropertyDef[] = [
  { key: PROP.DISPLAY_NAME, type: "string", fallbackValue: "" },
  { key: PROP.USER_ID, type: "string", fallbackValue: "" },
  { key: PROP.SUPPORTER_TYPE, type: "string", fallbackValue: "" },
  { key: PROP.FIRST_CAMPAIGN_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_CAMPAIGN_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_GUEST_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_PODCAST_SUPPORTED, type: "string", fallbackValue: "" },
  { key: PROP.LAST_ACTIVITY_AT, type: "string", fallbackValue: "" },
  { key: PROP.TOTAL_VOTES, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_BOOSTS, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_SHARES, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_COMMENTS, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_QUESTIONS, type: "number", fallbackValue: 0 },
  { key: PROP.TOTAL_TOPICS_SUGGESTED, type: "number", fallbackValue: 0 },
  /**
   * COUNTS EVERY PLEDGE THIS PERSON EVER AFFIRMED, including ones later revoked, lapsed or
   * refunded. It is a LIFETIME count of an act, not a measure of live commitments: the enricher
   * counts rows with a non-null `consent_confirmed_at`, which becomes true at the affirmation and
   * stays true whatever happens next.
   *
   * Stated here because a segment reading `total_pledges > 0` is written in the Resend dashboard by
   * someone who cannot see the query. "Has pledged at least once" is the audience it selects;
   * "currently has money committed" is NOT, and would need a different property.
   *
   * The `0` fallback is also the value every contact carried until P4, because the property was
   * provisioned in P3 and written by nothing.
   */
  { key: PROP.TOTAL_PLEDGES, type: "number", fallbackValue: 0 },
];
