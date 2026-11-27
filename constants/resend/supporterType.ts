// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
/**
 * Canonical supporter_type values — import these, never inline.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const SUPPORTER_TYPES = {
  VOTER: "voter",
  BOOSTER: "booster",
  SHARER: "sharer",
  COMMENTER: "commenter",
  QUESTION_ASKER: "question_asker",
  TOPIC_SUGGESTER: "topic_suggester",
  NEWSLETTER_SUBSCRIBER: "newsletter_subscriber",
} as const;

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface SupporterCounts {
  totalVotes: number;
  totalBoosts: number;
  totalComments: number;
  totalQuestions: number;
  totalTopics: number;
  totalShares: number;
}

/** Returns the single most-significant action a supporter has taken (pure linear
 *  ranking — no multi-action override). Monotonic: counts only grow, so a later
 *  lower-ranked action can never downgrade a richer supporter.
 *  Precedence (highest first):
 *  booster > question_asker > topic_suggester > commenter > sharer > voter > newsletter_subscriber * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export function deriveSupporterType(c: SupporterCounts): string {
  if (c.totalBoosts > 0) return SUPPORTER_TYPES.BOOSTER;
  if (c.totalQuestions > 0) return SUPPORTER_TYPES.QUESTION_ASKER;
  if (c.totalTopics > 0) return SUPPORTER_TYPES.TOPIC_SUGGESTER;
  if (c.totalComments > 0) return SUPPORTER_TYPES.COMMENTER;
  if (c.totalShares > 0) return SUPPORTER_TYPES.SHARER;
  if (c.totalVotes > 0) return SUPPORTER_TYPES.VOTER;
  return SUPPORTER_TYPES.NEWSLETTER_SUBSCRIBER;
}
