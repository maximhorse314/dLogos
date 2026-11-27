// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor favourite check and Shape tab counts,
// kept only for nominationLiveParity.pglite.ts. Never import it from app code.
import { and, eq, sql, type SQL } from "drizzle-orm";
import { nominationFavorites, topics } from "@/db/schema";
import type { Db } from "@/db/client";
import type { TopicFilter } from "@/services/topics";
import { getFavorite, type FavoriteSpec } from "./favoritesCore";

const NOMINATION_FAVORITE: FavoriteSpec<typeof nominationFavorites, "podcastId" | "nomineeProfileId"> = {
  table: nominationFavorites,
  keys: { podcastId: nominationFavorites.podcastId, nomineeProfileId: nominationFavorites.nomineeProfileId },
};

/** services/favorites/nominations.ts `isNominationFavorite`. */
export async function isNominationFavorite(db: Db, { profileId, podcastId, nomineeProfileId }: { profileId: string; podcastId: string; nomineeProfileId: string }): Promise<boolean> {
  return Boolean(await getFavorite(db, NOMINATION_FAVORITE, { profileId, target: { podcastId, nomineeProfileId } }));
}

function whereOf(q: TopicFilter & { type?: "statement" | "question" | null }): SQL | undefined {
  const where: SQL[] = [];
  if (q.nominationId) where.push(eq(topics.nominationId, q.nominationId));
  if (q.podcastId) where.push(eq(topics.podcastId, q.podcastId));
  if (q.speakerXHandle) where.push(sql`lower(${topics.speakerXHandle}) = lower(${q.speakerXHandle})`);
  if (q.speakerProfileId) where.push(eq(topics.speakerProfileId, q.speakerProfileId));
  if (q.type) where.push(eq(topics.type, q.type));
  if (q.source === "user") where.push(sql`${topics.source} is distinct from 'ai'`);
  if (q.source === "ai") where.push(eq(topics.source, "ai"));
  return where.length ? and(...where) : undefined;
}

/** services/topics/reads.ts `countTopicTabs`. */
export async function countTopicTabs(db: Db, filter: TopicFilter): Promise<{ all: number; statements: number; questions: number; featured: number }> {
  const [row] = await db
    .select({
      all: sql<number>`count(*)::int`,
      statements: sql<number>`(count(*) filter (where ${topics.type} = 'statement'))::int`,
      questions: sql<number>`(count(*) filter (where ${topics.type} = 'question'))::int`,
      featured: sql<number>`(count(*) filter (where ${topics.isFeatured}))::int`,
    })
    .from(topics)
    .where(whereOf(filter));
  return { all: Number(row?.all ?? 0), statements: Number(row?.statements ?? 0), questions: Number(row?.questions ?? 0), featured: Number(row?.featured ?? 0) };
}
