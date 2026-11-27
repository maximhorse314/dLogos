import { and, asc, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { serviceFail, serviceOk, type ServiceResult } from "@/lib/api/serviceResult";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";

export interface GuestShareSubject {
  podcast: { id: string; name: string; image_url: string | null };
  /** The most-voted nomination under the handle on the show; null when nobody nominated it. */
  nomination: { votes_count: number; nominee: { first_name: string | null; last_name: string | null; image_url: string | null } | null } | null;
}

export interface GuestShareQuery {
  podcastSlug: string;
  /** Bare or `@`-form, any case; null matches every nominee (the RPC's null filter). */
  xHandle: string | null;
}

/**
 * The guest share card's facts: the show by slug, and the nomination's vote count and nominee by X
 * handle (`get_podcast_nomination_votes` as `/og` called it, grouped by show and nominee, most
 * votes first). Every signature counts, private ones included (counted, never named; no signer is
 * read), as everywhere on the site. `data: null` when no show has the slug.
 */
export async function getGuestShareSubject(db: Db, { podcastSlug, xHandle }: GuestShareQuery): Promise<ServiceResult<GuestShareSubject | null>> {
  try {
    const where: SQL[] = [eq(podcasts.slug, podcastSlug)];
    if (xHandle) where.push(sql`lower(replace(${ns.xHandle}, '@', '')) = lower(replace(${xHandle}, '@', ''))`);
    const votes = count();
    const [show, top] = await Promise.all([
      db.select({ id: podcasts.id, name: podcasts.name, image_url: podcasts.imageUrl }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1),
      db
        .select({ votes, nomineeId: ns.nomineeProfileId, first: profiles.firstName, last: profiles.lastName, image: profiles.imageUrl, pId: profiles.id })
        .from(ns)
        .innerJoin(podcasts, eq(podcasts.id, ns.podcastId))
        .leftJoin(profiles, eq(profiles.id, ns.nomineeProfileId))
        .where(and(...where))
        .groupBy(ns.nomineeProfileId, ns.xHandle, profiles.id)
        .orderBy(desc(votes), asc(ns.nomineeProfileId))
        .limit(1),
    ]);
    if (!show[0]) return serviceOk(null);
    const row = top[0];
    return serviceOk({
      podcast: show[0],
      nomination: row
        ? { votes_count: Number(row.votes), nominee: row.pId ? { first_name: row.first, last_name: row.last, image_url: row.image } : null }
        : null,
    });
  } catch (error) {
    console.error("[podcastNominations] guest share read failed", { podcastSlug, xHandle, error });
    return serviceFail(500, "guest_share_read_failed", "We couldn't load this nomination.");
  }
}
