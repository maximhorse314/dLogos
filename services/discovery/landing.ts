import { and, asc, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { blogCategories, blogPosts, nominationSignatures as ns, profiles, topics, topicVotes } from "@/db/schema";
import type { Db } from "@/db/client";
import { renderableImage } from "@/lib/images/renderable";
import { bareHandle } from "@/services/profiles/identity";
import { iso, unique } from "./rows";
import type { LatestPost, NominationHighlights } from "./types";

/**
 * The landing's own reads: the latest posts (daily) and a featured nomination's comments and
 * topics (deploy tier). The activity band is `listSiteActivity` (feeds.ts).
 */

const actor = alias(profiles, "actor");

/** The newest published posts, with their category. */
export async function listLatestPosts(db: Db, { limit }: { limit: number }): Promise<LatestPost[]> {
  const rows = await db
    .select({
      slug: blogPosts.slug,
      title: blogPosts.title,
      description: blogPosts.description,
      contentMd: blogPosts.contentMd,
      coverImageUrl: blogPosts.coverImageUrl,
      publishedAt: blogPosts.publishedAt,
      category: blogCategories.name,
    })
    .from(blogPosts)
    .leftJoin(blogCategories, eq(blogCategories.id, blogPosts.categoryId))
    .where(eq(blogPosts.status, "published"))
    .orderBy(sql`${blogPosts.publishedAt} desc nulls last`, asc(blogPosts.slug))
    .limit(limit);
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    description: row.description ?? "",
    category: row.category ?? null,
    contentMd: row.contentMd ?? null,
    coverImageUrl: row.coverImageUrl ?? null,
    publishedAt: iso(row.publishedAt),
  }));
}

const COMMENTS = 6;
const TOPICS = 12;

/** A nomination's newest comments on public signatures and its most upvoted topics and questions. */
export async function getNominationHighlights(
  db: Db,
  subject: { podcastId: string; nomineeProfileId: string; xHandle: string },
): Promise<NominationHighlights> {
  const handle = bareHandle(subject.xHandle);
  const votes = sql<number>`(select count(*)::int from ${topicVotes} where ${topicVotes.topicId} = ${topics.id})`;
  const [comments, topicRows] = await Promise.all([
    db
      .select({ comment: ns.comment, first: actor.firstName, last: actor.lastName, username: actor.username, image: actor.imageUrl })
      .from(ns)
      .leftJoin(actor, eq(actor.id, ns.signerId))
      .where(and(eq(ns.podcastId, subject.podcastId), eq(ns.nomineeProfileId, subject.nomineeProfileId), eq(ns.isPublic, true), isNotNull(ns.comment)))
      .orderBy(desc(ns.createdAt), asc(ns.id))
      .limit(COMMENTS),
    db
      .select({ title: topics.title, type: topics.type, source: topics.source, votes })
      .from(topics)
      .where(
        and(
          eq(topics.podcastId, subject.podcastId),
          or(
            eq(topics.speakerProfileId, subject.nomineeProfileId),
            handle ? inArray(topics.speakerXHandle, unique([`@${handle}`, handle])) : undefined,
          ),
        ),
      )
      .orderBy(desc(votes), desc(topics.createdAt), asc(topics.id))
      .limit(TOPICS),
  ]);
  return {
    comments: comments
      .filter((row) => (row.comment ?? "").trim())
      .map((row) => ({
        name: `${row.first || row.username || "A supporter"}${row.last ? ` ${row.last[0]}.` : ""}`,
        imageUrl: renderableImage(row.image, "person") ?? "",
        comment: (row.comment ?? "").trim(),
      })),
    topics: topicRows
      .filter((row) => row.title)
      .map((row) => ({
        title: row.title,
        votes: Number(row.votes),
        source: row.source === "ai" ? ("ai" as const) : ("user" as const),
        kind: row.type === "question" ? ("question" as const) : ("topic" as const),
      })),
  };
}
