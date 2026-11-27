"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { logEvent } from "@/lib/errors";
import { SITE_URL } from "@/lib/seo";
import { CreateEpisodeCommentSchema, ReportEpisodeCommentSchema, UpsertRatingSchema } from "@/schemas/episode";
import {
  askEpisode as askEpisodeService,
  likeComment,
  notifyCommentReply,
  postComment as postCommentService,
  postCommentReport,
  rateEpisode as rateEpisodeService,
  readTranscriptPage,
  reportComment as reportCommentService,
  unlikeComment,
  TRANSCRIPT_MAX_PAGE,
  type AskAnswer,
  type PostedComment,
  type TranscriptPage,
} from "@/services/episodes";

/**
 * THE EPISODE PAGE'S SERVER ACTIONS over `services/episodes`: `guard` (the identity cookie's viewer,
 * a per-IP limit, the input) → `callService` → `effects` (the message, the capture, the side
 * effects off the response). The episode save is shared (`app/_shared/episodes/actions.ts`). A
 * signed-out viewer gets `error: "sign_in"`, which the island turns into its sign-in dialog. The
 * page is refreshed after a success, so the fan then sees the server's answer.
 */

const Uuid = z.string().uuid();

const LikeInput = z.object({ commentId: Uuid, liked: z.boolean() });

/** A comment's heart: like, or take the like back (`liked` is the state the fan sees now). */
export async function setCommentLike(raw: unknown): Promise<Envelope<{ liked: boolean }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: LikeInput,
      auth: "viewer",
      limit: { key: "/api/v2/episodes/comments/[commentId]/like", max: 60 },
      messages: { sign_in: "Please log in to like comments.", invalid_input: "Couldn't update this like." },
    });
    const like = { commentId: input.commentId, profileId: viewer!.profile_id };
    const reply = await callService(input.liked ? unlikeComment : likeComment, like, (r) => {
      if (!r.ok) return { message: "Couldn't update this like. Try again." };
      after(() => captureServerEvent(ANALYTICS_EVENTS.episode.commentLiked, { comment_id: input.commentId, active: r.data.liked }));
      return { data: { liked: r.data.liked }, message: r.data.liked ? "Liked." : "Like removed." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const RateInput = UpsertRatingSchema.extend({ episodeId: Uuid });

/** The rail's rating form: half stars and an optional review; a second rating replaces the first. */
export async function rateEpisode(raw: unknown): Promise<Envelope<{ stars: number; review: string | null }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: RateInput,
      auth: "viewer",
      limit: { key: "/api/v2/episodes/[id]/rating", max: 20 },
      messages: { sign_in: "Please log in to rate this episode.", invalid_input: "Pick a rating between half a star and five stars." },
    });
    const review = input.review?.trim() || null;
    const rating = { episodeId: input.episodeId, profileId: viewer!.profile_id, stars: input.stars, review };
    const reply = await callService(rateEpisodeService, rating, (r) => {
      if (!r.ok) return { message: "Failed to submit rating. Try again." };
      after(() => captureServerEvent(ANALYTICS_EVENTS.episode.ratingSubmitted, { episode_id: input.episodeId, stars: input.stars, has_review: !!review }));
      return { data: { stars: r.data.stars, review: r.data.review }, message: "Rating saved." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const CommentInput = CreateEpisodeCommentSchema.extend({ episodeId: Uuid });

/** The discussion composer: a comment or a reply; a reply notifies its parent's author, off the response. */
export async function postComment(raw: unknown): Promise<Envelope<{ comment: PostedComment }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: CommentInput,
      auth: "viewer",
      limit: { key: "/api/v2/episodes/[id]/comments", max: 20 },
      messages: { sign_in: "Please log in to post comments.", invalid_input: "Write something first." },
    });
    const profileId = viewer!.profile_id;
    const parentCommentId = input.parent_comment_id ?? null;
    const comment = { episodeId: input.episodeId, profileId, content: input.content, timestampMs: input.timestamp_ms ?? null, parentCommentId };
    const reply = await callService(postCommentService, comment, (r) => {
      if (!r.ok) return { message: r.error.code === "invalid_parent_comment" ? undefined : "Failed to post comment. Try again." };
      if (parentCommentId) {
        after(() => callService(notifyCommentReply, { episodeId: input.episodeId, parentCommentId, replierProfileId: profileId }).catch(() => undefined));
      }
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.episode.commentPosted, {
          episode_id: input.episodeId,
          is_reply: !!parentCommentId,
          has_timestamp: comment.timestampMs !== null,
        }),
      );
      return { data: { comment: r.data }, message: "Comment posted." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ReportInput = ReportEpisodeCommentSchema.extend({ commentId: Uuid });

/** A comment report; a new one pings moderation off the response. Reporting twice is fine. */
export async function reportComment(raw: unknown): Promise<Envelope<{ reported: true }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: ReportInput,
      auth: "viewer",
      limit: { key: "/api/v2/episodes/comments/[commentId]/report", max: 10 },
      messages: { sign_in: "Please log in to report comments.", invalid_input: "Reason is too long (max 500 characters)." },
    });
    const reason = input.reason?.trim() || null;
    const reply = await callService(reportCommentService, { commentId: input.commentId, profileId: viewer!.profile_id, reason }, (r) => {
      if (!r.ok) return { message: r.error.code === "comment_not_found" ? undefined : "Couldn't submit the report. Please try again." };
      if (r.data.isNew) after(() => postCommentReport(r.data, { reason, siteUrl: SITE_URL }));
      after(() => captureServerEvent(ANALYTICS_EVENTS.episode.commentReported, { comment_id: input.commentId }));
      return { data: { reported: true as const }, message: "Thanks. Our team will review this comment." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const AskInput = z.object({ episodeId: Uuid, question: z.string().trim().min(3).max(300) });

/** "Ask the episode": lexical retrieval over the transcript, answered by DeepSeek on the server. */
export async function askEpisode(raw: unknown): Promise<Envelope<AskAnswer>> {
  try {
    const { input } = await guard(raw, {
      schema: AskInput,
      auth: "viewer",
      limit: { key: "/api/v2/episodes/[id]/ask", max: 10 },
      messages: { sign_in: "Sign in to ask about this episode.", invalid_input: "Ask a question between 3 and 300 characters." },
    });
    const reply = await callService(askEpisodeService, input, (r) => {
      // Captured on submit, answered or not.
      after(() => captureServerEvent(ANALYTICS_EVENTS.episode.askSubmitted, { episode_id: input.episodeId }));
      if (r.ok) return { message: "Answer ready." };
      if (r.error.code === "ask_failed") logEvent("error", "[episode ask] the model did not answer", { episodeId: input.episodeId, cause: String(r.error.cause) });
      return {};
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const TranscriptInput = z.object({ episodeId: Uuid, page: z.number().int().min(0).max(TRANSCRIPT_MAX_PAGE) });

/** One page of the "Full transcript" (public: no viewer needed). */
export async function loadTranscriptPage(raw: unknown): Promise<Envelope<TranscriptPage>> {
  try {
    const { input } = await guard(raw, {
      schema: TranscriptInput,
      limit: { key: "/api/v2/episodes/[id]/transcript", max: 60 },
      messages: { invalid_input: "We couldn't load this transcript." },
    });
    const reply = await callService(readTranscriptPage, input, (r) => (r.ok ? {} : { message: "We couldn't load this transcript." }));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
