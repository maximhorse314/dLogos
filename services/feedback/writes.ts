import { AppError } from "@/lib/errors";
import { feedbacks } from "@/db/schema";
import type { Db } from "@/db/client";
import { confirmUploads, mintUploads, UPLOAD_POLICIES, type ClaimedFile, type StoredUpload, type UploadSlot } from "@/services/uploads";
import type { FeedbackRow, FeedbackSender, InquiryKind, PodcastSuggestion, SpeakerSuggestion } from "./types";

/**
 * THE FEEDBACK WRITES: one core (`recordFeedback`, the `feedbacks` insert) and its variants, one per
 * surface's fixed policy: an inquiry (top rating, `kind` in metadata), the two suggestions (an
 * inquiry with its own payload), and the Feedback dialog (a rating, a comment, checked attachments).
 */

const firstIp = (ip: string) => ip.split(",")[0].trim();

/** The core: one `feedbacks` row. Throws on a failed insert (`callService` reports it). */
export async function recordFeedback(db: Db, row: FeedbackRow): Promise<{ id: string }> {
  const [saved] = await db
    .insert(feedbacks)
    .values({ profileId: row.profileId, rating: row.rating, comment: row.comment, metadata: row.metadata })
    .returning({ id: feedbacks.id });
  return { id: saved.id };
}

/** A variant: an inquiry (a sponsor brief, a podcast claim), at the top rating, its kind and sender in `metadata`. */
export async function recordInquiry(
  db: Db,
  input: { kind: InquiryKind; comment: string; from: FeedbackSender; details?: Record<string, unknown> },
): Promise<{ id: string; kind: InquiryKind }> {
  const { kind, comment, from, details } = input;
  const { id } = await recordFeedback(db, {
    profileId: from.profileId,
    rating: 5,
    comment,
    metadata: { kind, pageUrl: from.pageUrl, userAgent: from.userAgent, ip: firstIp(from.ip), ...details },
  });
  return { id, kind };
}

/** "X: @a • IG: b", or a placeholder: the speaker suggestion's handles, in one line. */
export function speakerHandles(input: SpeakerSuggestion): string {
  return (
    [
      input.xHandle && `X: ${input.xHandle}`,
      input.instagramHandle && `IG: ${input.instagramHandle}`,
      input.tiktokHandle && `TikTok: ${input.tiktokHandle}`,
      input.youtubeHandle && `YouTube: ${input.youtubeHandle}`,
      input.linkedinHandle && `LinkedIn: ${input.linkedinHandle}`,
      input.redditHandle && `Reddit: ${input.redditHandle}`,
    ]
      .filter(Boolean)
      .join(" • ") || "No handles provided"
  );
}

/** A variant: "Suggest a podcast" (`/podcasts`), the suggestion kept whole in `metadata.suggestion`. */
export async function recordPodcastSuggestion(db: Db, input: { suggestion: PodcastSuggestion; from: FeedbackSender }) {
  const { podcastName, podcastUrl, reason } = input.suggestion;
  const comment = `Podcast suggestion: ${podcastName}${podcastUrl ? ` (${podcastUrl})` : ""}. Reason: ${reason || "none given"}`;
  return recordInquiry(db, { kind: "podcast_suggestion", comment, from: input.from, details: { suggestion: input.suggestion } });
}

/** A variant: "Add a speaker" (`/speakers`), the suggestion kept whole in `metadata.suggestion`. */
export async function recordSpeakerSuggestion(db: Db, input: { suggestion: SpeakerSuggestion; from: FeedbackSender }) {
  const { speakerName, reason } = input.suggestion;
  const comment = `Speaker suggestion: ${speakerName} [${speakerHandles(input.suggestion)}]. Reason: ${reason || "none given"}`;
  return recordInquiry(db, { kind: "speaker_suggestion", comment, from: input.from, details: { suggestion: input.suggestion } });
}

const ownerOf = (sender: Pick<FeedbackSender, "profileId">) => sender.profileId ?? "anon";

/** Step 1 of feedback with attachments: one signed upload per file, checked against the policy. */
export async function prepareFeedbackUploads(
  _db: Db,
  input: { sender: Pick<FeedbackSender, "profileId">; files: ClaimedFile[] },
): Promise<UploadSlot[]> {
  return mintUploads(UPLOAD_POLICIES.feedbackAttachment, { owner: ownerOf(input.sender), files: input.files });
}

/**
 * A variant: the Feedback dialog's submission, with or without attachments. The uploads (if any)
 * are checked and moved into `feedback-attachments`, then the row is written. The Slack message is
 * the caller's side effect (`postFeedback`, in `effects`), never part of this write.
 */
export async function submitFeedback(
  db: Db,
  input: { sender: FeedbackSender; rating: number; comment: string; attachments?: string[] },
): Promise<{ id: string; attachments: StoredUpload[] }> {
  const comment = input.comment.trim();
  if (!comment) throw new AppError("invalid_input", { details: { comment: "required" } });
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new AppError("invalid_input", { details: { rating: "1 to 5" } });
  }
  const paths = input.attachments ?? [];
  const attachments = paths.length
    ? await confirmUploads(UPLOAD_POLICIES.feedbackAttachment, { owner: ownerOf(input.sender), paths })
    : [];
  const { id } = await recordFeedback(db, {
    profileId: input.sender.profileId,
    rating: input.rating,
    comment,
    metadata: {
      pageUrl: input.sender.pageUrl,
      userAgent: input.sender.userAgent,
      ip: firstIp(input.sender.ip),
      timestamp: new Date().toISOString(),
      ...(attachments.length ? { attachments: attachments.map(({ url, mime, bytes }) => ({ url, mime, bytes })) } : {}),
    },
  });
  return { id, attachments };
}
