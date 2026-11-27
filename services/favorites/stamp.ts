import { count, eq, max, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { nominationFavorites, podcastFavorites, speakerFavorites } from "@/db/schema";
import type { Db } from "@/db/client";

/**
 * What a fan's favourites ARE, in one short string: each table's row count and newest
 * `created_at`. Any add or remove changes it (an add moves the newest time, a remove the count),
 * so a copy of the lists kept with its stamp is current exactly while the stamp is unchanged. One
 * round trip over the `profile_id` indexes; it says nothing about the favourites' own fields
 * (names, live numbers).
 */
export async function getFavoritesStamp(db: Db, { profileId }: { profileId: string }): Promise<string> {
  const part = (label: string, t: typeof podcastFavorites | typeof speakerFavorites | typeof nominationFavorites) =>
    db
      .select({ label: sql<string>`${label}::text`.as("label"), n: count(), at: max(t.createdAt) })
      .from(t)
      .where(eq(t.profileId, profileId));
  const rows = await unionAll(part("podcasts", podcastFavorites), part("speakers", speakerFavorites), part("nominations", nominationFavorites));
  return rows
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((r) => `${r.label}:${r.n}:${r.at ?? ""}`)
    .join("|");
}
