/**
 * THE FEEDBACK SERVICE'S TYPES. A row in `feedbacks` is the operation; the Slack post to the team's
 * feedback channel is its caller's side effect (`effects`).
 */

export interface FeedbackRow {
  profileId: string | null;
  rating: number;
  comment: string | null;
  metadata: Record<string, unknown>;
}

/** Who sent a submission, from their own request (the action reads it; the service never sees headers). */
export interface FeedbackSender {
  profileId: string | null;
  pageUrl: string;
  userAgent: string;
  /** The request's `x-forwarded-for`; only the client's own (first) address is kept. */
  ip: string;
}

/** The sender as the Slack message names them: the signed-in fan's email and name, or null. */
export interface SlackMeta extends FeedbackSender {
  user: { email: string; name: string } | null;
}

/** The kinds of inquiry a marketing or browse page sends; stored as `metadata.kind`. */
export type InquiryKind = "sponsor_brief" | "podcast_claim" | "podcast_suggestion" | "speaker_suggestion";

export interface PodcastSuggestion {
  podcastName: string;
  podcastUrl?: string;
  reason?: string;
}

export interface SpeakerSuggestion {
  speakerName: string;
  xHandle?: string;
  instagramHandle?: string;
  tiktokHandle?: string;
  linkedinHandle?: string;
  redditHandle?: string;
  youtubeHandle?: string;
  reason?: string;
}

/** A checked attachment (`services/uploads`): images show inline in Slack, anything else is a link. */
export interface FeedbackAttachment {
  url: string;
  mime: string;
}
