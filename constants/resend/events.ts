// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
// DYNAMIC_SEGMENTS is imported as a value (not just a type) on purpose: it's the
// compile-time guard — this file won't build if a referenced kind is removed from it.
import { GLOBAL_SEGMENTS, DYNAMIC_SEGMENTS, type SegmentDescriptor, type DynamicSegmentKind } from "./segments";

/**
 * Canonical event names — import these, never inline.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const RESEND_EVENTS = {
  CAMPAIGN_VOTED: "campaign.voted",
  CAMPAIGN_BOOSTED: "campaign.boosted",
  CAMPAIGN_SHARED: "campaign.shared",
  /**
   * The MARKETING tier, and only that (P3). A pledge's own receipts are durable
   * money mail: a row in `podcast_pledge_communications`, rendered and stored at
   * enqueue, sent by the drainer, readable afterwards. This event exists so a
   * pledger lands in the right segments for campaign updates.
   *
   * NEVER route a receipt through it. This path is fire-and-forget, gated on
   * `DEBUG_RESEND_SYNC`, and keeps no record of what was sent, which is the exact
   * opposite of what D10 requires of anything about money.
   */
  CAMPAIGN_PLEDGED: "campaign.pledged",
  COMMENT_ADDED: "comment.added",
  QUESTION_ASKED: "question.asked",
  TOPIC_SUGGESTED: "topic.suggested",
  NEWSLETTER_SUBSCRIBED: "newsletter.subscribed",
  MILESTONE_REACHED: "milestone.reached",
} as const;

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface EventEffect {
  resendEvent: string;
  globalSegments: SegmentDescriptor[];
  dynamicSegments: DynamicSegmentKind[];
}

/** Phase 4 wires user-action events. Properties come from the universal enricher,
 *  not per-event functions. * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const EVENT_REGISTRY: Record<string, EventEffect> = {
  [RESEND_EVENTS.CAMPAIGN_VOTED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_VOTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_VOTERS],
    dynamicSegments: ["campaignVoters", "podcast", "guest"],
  },
  [RESEND_EVENTS.COMMENT_ADDED]: {
    resendEvent: RESEND_EVENTS.COMMENT_ADDED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_COMMENTERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignCommenters", "podcast", "guest"],
  },
  [RESEND_EVENTS.CAMPAIGN_BOOSTED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_BOOSTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_BOOSTERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignBoosters", "podcast", "guest"],
  },
  [RESEND_EVENTS.CAMPAIGN_SHARED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_SHARED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_SHARERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignSharers", "podcast", "guest"],
  },
  [RESEND_EVENTS.CAMPAIGN_PLEDGED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_PLEDGED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_PLEDGERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignPledgers", "podcast", "guest"],
  },
  [RESEND_EVENTS.QUESTION_ASKED]: {
    resendEvent: RESEND_EVENTS.QUESTION_ASKED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_QUESTION_ASKERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignQuestionAskers", "podcast", "guest"],
  },
  [RESEND_EVENTS.TOPIC_SUGGESTED]: {
    resendEvent: RESEND_EVENTS.TOPIC_SUGGESTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_TOPIC_SUGGESTERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignTopicSuggesters", "podcast", "guest"],
  },
  [RESEND_EVENTS.NEWSLETTER_SUBSCRIBED]: {
    resendEvent: RESEND_EVENTS.NEWSLETTER_SUBSCRIBED,
    globalSegments: [GLOBAL_SEGMENTS.NEWSLETTER_SUBSCRIBERS],
    dynamicSegments: [],
  },
};
