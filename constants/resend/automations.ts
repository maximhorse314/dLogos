// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { RESEND_EVENTS } from "./events";

/**
 * Base automations + email templates the marketing/outreach team creates in the Resend
 * dashboard. The system does NOT create these (see docs/runbooks/resend-maintainers.md);
 * they are declared here so the registry stays the single source of truth, and
 * bootstrap-resend logs them as a reminder. Lists ALL expected automations/templates (one per event).
 * Only campaign.voted is live today; the rest activate as each per-event phase ships.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export interface AutomationDecl {
  /** Stable slug for the automation (lowercase/underscores). */
  key: string;
  /** The custom event that triggers it. */
  triggerEvent: (typeof RESEND_EVENTS)[keyof typeof RESEND_EVENTS];
  /** What the email should do — guidance for marketing. */
  purpose: string;
}

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export const BASE_AUTOMATIONS: AutomationDecl[] = [
  {
    key: "campaign_voted_welcome",
    triggerEvent: RESEND_EVENTS.CAMPAIGN_VOTED,
    purpose: "Thank a supporter for voting and point them back to the nomination they backed. (Live today.)",
  },
  {
    key: "campaign_boosted_thanks",
    triggerEvent: RESEND_EVENTS.CAMPAIGN_BOOSTED,
    purpose: "Thank a supporter for boosting (crowdfunding) a campaign and confirm their contribution.",
  },
  {
    key: "campaign_pledged_thanks",
    triggerEvent: RESEND_EVENTS.CAMPAIGN_PLEDGED,
    purpose:
      "Welcome a pledger into the campaign's updates. MARKETING ONLY: the pledge's own confirmation receipt is durable money mail sent from podcast_pledge_communications, so this automation must never restate the amount, the beneficiary or the charge terms.",
  },
  {
    key: "campaign_shared_thanks",
    triggerEvent: RESEND_EVENTS.CAMPAIGN_SHARED,
    purpose: "Thank a supporter for sharing a campaign and nudge them to invite others.",
  },
  {
    key: "comment_added_ack",
    triggerEvent: RESEND_EVENTS.COMMENT_ADDED,
    purpose: "Acknowledge a supporter's comment and invite them back into the discussion.",
  },
  {
    key: "question_asked_ack",
    triggerEvent: RESEND_EVENTS.QUESTION_ASKED,
    purpose: "Acknowledge a submitted question and let them know it may be asked on the show.",
  },
  {
    key: "topic_suggested_ack",
    triggerEvent: RESEND_EVENTS.TOPIC_SUGGESTED,
    purpose: "Acknowledge a suggested topic and encourage further input.",
  },
  {
    key: "newsletter_subscribed_welcome",
    triggerEvent: RESEND_EVENTS.NEWSLETTER_SUBSCRIBED,
    purpose: "Welcome a new newsletter subscriber and set expectations for what they'll receive.",
  },
  {
    key: "milestone_reached_celebrate",
    triggerEvent: RESEND_EVENTS.MILESTONE_REACHED,
    purpose: "Celebrate a campaign milestone with the supporters who helped reach it.",
  },
];
