import { and, eq } from "drizzle-orm";
import { AppError } from "@/lib/errors";
import { podcasts, profiles, topicVotes, topics } from "@/db/schema";
import type { Db } from "@/db/client";
import { classifyTopicType } from "@/utils/topicClassifier";

/**
 * THE TOPIC WRITES: a new topic or question (auto-upvoted by its creator) and the upvote, added or
 * removed. Inputs are parsed by the caller's `guard`; the creator / voter is the caller's verified
 * identity. Side effects (capture) are the caller's `effects`.
 */

export interface NewTopic {
  creatorId: string;
  podcastId: string;
  title: string;
  /** Omitted: the classifier decides (a "?" is a question; otherwise the model, else a regex). */
  type?: "statement" | "question";
  description?: string | null;
  /**
   * ONE speaker identity, never both: the `tg_sync_topic_speaker_profile` trigger derives the
   * other (a NULL handle for an X-less speaker) and raises when two disagree. Neither: a show-level topic.
   */
  speakerProfileId?: string | null;
  speakerXHandle?: string | null;
  sourceUrl?: string | null;
}

export interface CreatedTopic {
  id: string;
  type: "statement" | "question";
  title: string;
  description: string | null;
  nomination_id: null;
  podcast_id: string | null;
  speaker_x_handle: string | null;
  source_url: string | null;
  creator_id: string;
  created_at: string;
  updated_at: string;
  votes_count: 1;
  comments_count: 0;
  has_voted: true;
  creator?: { id: string; first_name: string | null; last_name: string | null; x_handle: string | null; image_url: string | null; username: string | null };
}

/**
 * Creates the topic and its creator's upvote in one transaction. `nomination_id` is never set:
 * the column still references the deprecated `podcast_nomination_votes` (docs/tech-debt.md); a
 * topic is keyed by its show and speaker. `not_found` when the show does not exist.
 */
export async function createTopic(db: Db, input: NewTopic): Promise<CreatedTopic> {
  const [show] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.id, input.podcastId)).limit(1);
  if (!show) throw new AppError("not_found", { details: { podcastId: input.podcastId } });
  const type = input.type ?? (await classifyTopicType(input.title));

  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(topics)
      .values({
        type,
        title: input.title,
        description: input.description || null,
        nominationId: null,
        podcastId: input.podcastId,
        speakerProfileId: input.speakerProfileId || null,
        speakerXHandle: input.speakerXHandle || null,
        sourceUrl: input.sourceUrl || null,
        creatorId: input.creatorId,
      })
      .returning({
        id: topics.id,
        type: topics.type,
        title: topics.title,
        description: topics.description,
        podcastId: topics.podcastId,
        speakerXHandle: topics.speakerXHandle,
        sourceUrl: topics.sourceUrl,
        creatorId: topics.creatorId,
        createdAt: topics.createdAt,
        updatedAt: topics.updatedAt,
      });
    await tx.insert(topicVotes).values({ topicId: created.id, voterId: input.creatorId });
    return created;
  });

  const [creator] = await db
    .select({ id: profiles.id, first_name: profiles.firstName, last_name: profiles.lastName, x_handle: profiles.xHandle, image_url: profiles.imageUrl, username: profiles.username })
    .from(profiles)
    .where(eq(profiles.id, input.creatorId))
    .limit(1);

  return {
    id: row.id,
    type: row.type as CreatedTopic["type"],
    title: row.title,
    description: row.description,
    nomination_id: null,
    podcast_id: row.podcastId,
    speaker_x_handle: row.speakerXHandle,
    source_url: row.sourceUrl,
    creator_id: row.creatorId,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
    votes_count: 1,
    comments_count: 0,
    has_voted: true,
    ...(creator ? { creator } : {}),
  };
}

/** The foreign key a driver error names (Drizzle wraps it as `cause`). */
const violatedKey = (error: unknown): string | undefined => {
  const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } } | null;
  const pg = e?.code === "23503" ? e : e?.cause?.code === "23503" ? e.cause : null;
  return pg?.constraint;
};

/**
 * Upvotes a topic in ONE statement: the insert, the topic vouched for by its foreign key (no read
 * first). Already upvoted is not an error: `isNew: false`. `not_found` for an unknown topic.
 */
export async function voteTopic(db: Db, input: { topicId: string; voterId: string }): Promise<{ voted: true; isNew: boolean }> {
  try {
    const inserted = await db
      .insert(topicVotes)
      .values({ topicId: input.topicId, voterId: input.voterId })
      .onConflictDoNothing({ target: [topicVotes.topicId, topicVotes.voterId] })
      .returning({ id: topicVotes.id });
    return { voted: true, isNew: inserted.length > 0 };
  } catch (error) {
    if (violatedKey(error) === "topic_votes_topic_id_fkey") throw new AppError("not_found", { details: { topicId: input.topicId }, cause: error });
    throw error;
  }
}

/** Removes the voter's upvote. No vote to remove is not an error: `removed: false`. */
export async function unvoteTopic(db: Db, input: { topicId: string; voterId: string }): Promise<{ voted: false; removed: boolean }> {
  const deleted = await db
    .delete(topicVotes)
    .where(and(eq(topicVotes.topicId, input.topicId), eq(topicVotes.voterId, input.voterId)))
    .returning({ id: topicVotes.id });
  return { voted: false, removed: deleted.length > 0 };
}
