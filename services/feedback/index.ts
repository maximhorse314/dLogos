/**
 * Feedback: the Feedback dialog (with checked attachments), the marketing pages' inquiries and the
 * browse pages' suggestions. One `feedbacks` row per submission (`writes.ts`); the team's Slack
 * message is the caller's side effect (`slack.ts`, run in `effects`).
 */
export {
  recordFeedback,
  recordInquiry,
  recordPodcastSuggestion,
  recordSpeakerSuggestion,
  prepareFeedbackUploads,
  submitFeedback,
} from "./writes";
export { postFeedback, postInquiry, postPodcastSuggestion, postSpeakerSuggestion, postToFeedbackChannel } from "./slack";
export type { FeedbackAttachment, FeedbackRow, FeedbackSender, InquiryKind, PodcastSuggestion, SlackMeta, SpeakerSuggestion } from "./types";
