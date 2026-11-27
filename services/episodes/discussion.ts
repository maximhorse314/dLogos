import { and, eq } from "drizzle-orm";
import { episodeCommentLikes, episodeCommentReports, episodeComments, episodes, notifications, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { personName } from "@/services/profiles/identity";
import { postToFeedbackChannel } from "@/services/feedback";
import type { CommentReport, EpisodeActor, PostedComment } from "./types";

/**
 * THE DISCUSSION'S WRITES: a comment (single-level threads), a like, a report. The actor is the
 * verified viewer (`guard`); the reply notification and the moderation ping are side effects the
 * caller runs off the response (`notifyCommentReply`, `postCommentReport`).
 */

export interface NewComment extends EpisodeActor {
  episodeId: string;
  content: string;
  timestampMs: number | null;
  parentCommentId: string | null;
}

/** Posts a comment. A reply's parent must be a top-level comment of this episode (`invalid_parent_comment`). */
export async function postComment(db: Db, { episodeId, profileId, content, timestampMs, parentCommentId }: NewComment): Promise<PostedComment> {
  if (parentCommentId) {
    const [parent] = await db
      .select({ episodeId: episodeComments.episodeId, parentCommentId: episodeComments.parentCommentId })
      .from(episodeComments)
      .where(eq(episodeComments.id, parentCommentId))
      .limit(1);
    if (!parent || parent.episodeId !== episodeId || parent.parentCommentId) {
      throw new AppError("invalid_parent_comment", { details: { episodeId, parentCommentId } });
    }
  }
  const [row] = await db
    .insert(episodeComments)
    .values({ episodeId, profileId, content, timestampMs, parentCommentId })
    .returning({
      id: episodeComments.id,
      content: episodeComments.content,
      timestamp_ms: episodeComments.timestampMs,
      parent_comment_id: episodeComments.parentCommentId,
      created_at: episodeComments.createdAt,
    });
  return row;
}

/**
 * The in-app notification to a reply's parent author (`EPISODE_COMMENT_REPLY`). Skips a self-reply
 * and an author with no Supabase auth user (wallet-only or anonymous). `true` when one was written.
 */
export async function notifyCommentReply(
  db: Db,
  { episodeId, parentCommentId, replierProfileId }: { episodeId: string; parentCommentId: string; replierProfileId: string },
): Promise<boolean> {
  const [[parent], [episode], [replier]] = await Promise.all([
    db
      .select({ profileId: episodeComments.profileId, content: episodeComments.content, recipient: profiles.supabaseUserId })
      .from(episodeComments)
      .leftJoin(profiles, eq(profiles.id, episodeComments.profileId))
      .where(eq(episodeComments.id, parentCommentId))
      .limit(1),
    db
      .select({ slug: episodes.slug, title: episodes.title, podcastSlug: podcasts.slug })
      .from(episodes)
      .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
      .where(eq(episodes.id, episodeId))
      .limit(1),
    db
      .select({ firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username })
      .from(profiles)
      .where(eq(profiles.id, replierProfileId))
      .limit(1),
  ]);
  if (!parent || !episode || !parent.recipient || parent.profileId === replierProfileId) return false;
  await db.insert(notifications).values({
    type: "EPISODE_COMMENT_REPLY",
    severity: "LOW",
    message: null,
    metadata: {
      podcast_slug: episode.podcastSlug ?? "",
      episode_slug: episode.slug,
      episode_title: episode.title,
      replier_name: personName(replier?.firstName, replier?.lastName) || replier?.username || null,
      comment_excerpt: (parent.content ?? "").slice(0, 80),
    },
    from: null,
    to: parent.recipient,
  });
  return true;
}

type LikeInput = EpisodeActor & { commentId: string };

/** Likes a comment; idempotent. */
export async function likeComment(db: Db, { commentId, profileId }: LikeInput): Promise<{ liked: boolean }> {
  await db.insert(episodeCommentLikes).values({ commentId, profileId }).onConflictDoNothing();
  return { liked: true };
}

/** Takes a like back; idempotent. */
export async function unlikeComment(db: Db, { commentId, profileId }: LikeInput): Promise<{ liked: boolean }> {
  await db.delete(episodeCommentLikes).where(and(eq(episodeCommentLikes.commentId, commentId), eq(episodeCommentLikes.profileId, profileId)));
  return { liked: false };
}

/**
 * Reports a comment (`comment_not_found` when it is gone). Idempotent per reporter: a second
 * report is `isNew: false`, so the caller pings moderation once. Returns what the ping says.
 */
export async function reportComment(db: Db, { commentId, profileId, reason }: EpisodeActor & { commentId: string; reason: string | null }): Promise<CommentReport> {
  const [comment] = await db
    .select({
      id: episodeComments.id,
      content: episodeComments.content,
      authorId: profiles.id,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      username: profiles.username,
      episodeSlug: episodes.slug,
      episodeTitle: episodes.title,
      podcastSlug: podcasts.slug,
    })
    .from(episodeComments)
    .leftJoin(profiles, eq(profiles.id, episodeComments.profileId))
    .leftJoin(episodes, eq(episodes.id, episodeComments.episodeId))
    .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(eq(episodeComments.id, commentId))
    .limit(1);
  if (!comment) throw new AppError("comment_not_found", { details: { commentId } });
  const inserted = await db
    .insert(episodeCommentReports)
    .values({ commentId, reporterProfileId: profileId, reason })
    .onConflictDoNothing()
    .returning({ id: episodeCommentReports.id });
  return {
    isNew: inserted.length > 0,
    commentId: comment.id,
    content: comment.content,
    authorName: personName(comment.firstName, comment.lastName) || comment.username || comment.authorId || "?",
    episodeTitle: comment.episodeTitle ?? "?",
    episodePath: `/podcasts/${comment.podcastSlug}/episodes/${comment.episodeSlug}`,
  };
}

/**
 * The moderation ping for a new report, to the team's feedback Slack channel through the one
 * poster (`services/feedback` `postToFeedbackChannel`: never throws, never posts in demo mode).
 */
export async function postCommentReport(report: CommentReport, { reason, siteUrl }: { reason: string | null; siteUrl: string }): Promise<boolean> {
  const text =
    "🚩 Episode comment reported\n" +
    `Episode: ${report.episodeTitle} (${siteUrl}${report.episodePath}#discussion)\n` +
    `Author: ${report.authorName}\n` +
    `Comment: "${report.content.slice(0, 300)}"\n` +
    `Reason: ${reason ?? "(none given)"}\n` +
    `Comment ID: ${report.commentId}`;
  return postToFeedbackChannel(text);
}
