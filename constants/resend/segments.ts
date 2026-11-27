// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import type { SupporterPayload } from "./types";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface SegmentDescriptor {
  key: string;
  name: string;
}

/**
 * Static global segments (full MVP set; Phase 1 only uses ALL_VOTERS).
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const GLOBAL_SEGMENTS = {
  ALL_VOTERS: { key: "global:all_voters", name: "All Voters" },
  ALL_BOOSTERS: { key: "global:all_boosters", name: "All Boosters" },
  ALL_SHARERS: { key: "global:all_sharers", name: "All Sharers" },
  ALL_COMMENTERS: { key: "global:all_commenters", name: "All Commenters" },
  ALL_QUESTION_ASKERS: { key: "global:all_question_askers", name: "All Question Askers" },
  ALL_TOPIC_SUGGESTERS: { key: "global:all_topic_suggesters", name: "All Topic Suggesters" },
  ALL_PLEDGERS: { key: "global:all_pledgers", name: "All Pledgers" },
  NEWSLETTER_SUBSCRIBERS: { key: "global:newsletter_subscribers", name: "Newsletter Subscribers" },
  HIGH_INTENT_SUPPORTERS: { key: "global:high_intent_supporters", name: "High Intent Supporters" },
} as const satisfies Record<string, SegmentDescriptor>;

/** A per-action "campaign" segment keyed to the most specific scope present. */
function scopedActionSegment(
  p: SupporterPayload,
  suffix: string,
  label: string
): SegmentDescriptor | null {
  if (p.guest && p.podcast)
    return { key: `campaign:${p.guest.slug}_${p.podcast.slug}:${suffix}`, name: `${p.guest.name} × ${p.podcast.name} — ${label}` };
  if (p.podcast) return { key: `podcast:${p.podcast.slug}:${suffix}`, name: `${p.podcast.name} — ${label}` };
  if (p.guest) return { key: `guest:${p.guest.slug}:${suffix}`, name: `${p.guest.name} — ${label}` };
  return null;
}

/** Dynamic segments derived from the payload. Stable slug-based KEY (for the
 *  resend_segments cache) + readable NAME (shown in the Resend dashboard). * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export const DYNAMIC_SEGMENTS = {
  podcast: (p: SupporterPayload): SegmentDescriptor | null =>
    p.podcast ? { key: `podcast:${p.podcast.slug}`, name: `${p.podcast.name} Supporters` } : null,
  guest: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest ? { key: `guest:${p.guest.slug}`, name: `${p.guest.name} Supporters` } : null,
  campaignVoters: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:voters`, name: `${p.guest.name} × ${p.podcast.name} — Voters` } : null,
  campaignCommenters: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:commenters`, name: `${p.guest.name} × ${p.podcast.name} — Commenters` } : null,
  campaignBoosters: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:boosters`, name: `${p.guest.name} × ${p.podcast.name} — Boosters` } : null,
  campaignSharers: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:sharers`, name: `${p.guest.name} × ${p.podcast.name} — Sharers` } : null,
  campaignPledgers: (p: SupporterPayload): SegmentDescriptor | null =>
    scopedActionSegment(p, "pledgers", "Pledgers"),
  campaignQuestionAskers: (p: SupporterPayload): SegmentDescriptor | null =>
    scopedActionSegment(p, "question_askers", "Question Askers"),
  campaignTopicSuggesters: (p: SupporterPayload): SegmentDescriptor | null =>
    scopedActionSegment(p, "topic_suggesters", "Topic Suggesters"),
} as const;

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export type DynamicSegmentKind = keyof typeof DYNAMIC_SEGMENTS;
