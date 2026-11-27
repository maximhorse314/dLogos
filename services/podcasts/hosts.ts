import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { podcastHosts, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import type { HostedPodcast } from "./types";

/**
 * The speaker side of `podcast_hosts`: which shows a profile hosts. (A show's own hosts are read
 * with the show, `getPodcastGate`.)
 */

/** The shows a profile hosts, oldest link first; a show without a name or slug is left out. */
export async function listHostedPodcasts(db: Db, { profileId }: { profileId: string }): Promise<HostedPodcast[]> {
  return toHostedPodcasts(await hostedPodcastsQuery(db, { profileId }));
}

/**
 * `listHostedPodcasts`' builder (unawaited, `db/bundle.ts`): the profile's host links with their shows,
 * oldest link first (`n` orders them inside a bundle). `profileId` in hand, or an expression the
 * statement resolves (`IdRef`: the profile page keyed by its slug). Map with `toHostedPodcasts`.
 */
export function hostedPodcastsQuery(db: Db, { profileId }: { profileId: IdRef }) {
  return db
    .select({
      ...jsonFields({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl }),
      n: sql<number>`row_number() over (order by ${podcastHosts.createdAt})`.as("n"),
    })
    .from(podcastHosts)
    .innerJoin(podcasts, eq(podcasts.id, podcastHosts.podcastId))
    .where(eq(podcastHosts.profileId, profileId))
    .orderBy(asc(podcastHosts.createdAt));
}

/** `hostedPodcastsQuery`'s rows (awaited or a bundle's JSON) as the hosted shows: those with a name and a slug. */
export function toHostedPodcasts(raws: readonly unknown[]): HostedPodcast[] {
  return (raws as Array<HostedPodcast & { n?: unknown }>).flatMap(({ id, name, slug, image_url }) => (name && slug ? [{ id, name, slug, image_url }] : []));
}

/**
 * Make `podcastIds` exactly the shows `profileId` hosts, in one transaction: the profile leaves the
 * shows not listed and joins new ones as their LAST host (never displacing a primary host).
 * Throws `not_found` when one of the shows does not exist. Returns the hosted list after the write.
 */
export async function setHostedPodcasts(db: Db, { profileId, podcastIds }: { profileId: string; podcastIds: string[] }): Promise<HostedPodcast[]> {
  const wanted = Array.from(new Set(podcastIds));
  await db.transaction(async (tx) => {
    if (wanted.length) {
      const found = await tx.select({ id: podcasts.id }).from(podcasts).where(inArray(podcasts.id, wanted));
      if (found.length !== wanted.length) throw new AppError("not_found", { details: { reason: "podcast" } });
    }
    await tx
      .delete(podcastHosts)
      .where(and(eq(podcastHosts.profileId, profileId), wanted.length ? notInArray(podcastHosts.podcastId, wanted) : undefined));
    const current = new Set((await tx.select({ podcastId: podcastHosts.podcastId }).from(podcastHosts).where(eq(podcastHosts.profileId, profileId))).map((r) => r.podcastId));
    for (const podcastId of wanted.filter((id) => !current.has(id))) {
      const [last] = await tx
        .select({ position: podcastHosts.position })
        .from(podcastHosts)
        .where(eq(podcastHosts.podcastId, podcastId))
        .orderBy(desc(podcastHosts.position))
        .limit(1);
      await tx.insert(podcastHosts).values({ podcastId, profileId, position: last ? last.position + 1 : 0 });
    }
  });
  return listHostedPodcasts(db, { profileId });
}
