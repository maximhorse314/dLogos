import { and, asc, desc, eq, exists, isNotNull, or, sql } from "drizzle-orm";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { bareHandle, personName } from "@/services/profiles/identity";
import { iso, notHidden } from "./rows";

/**
 * THE CRAWLER INDEXES: what the sitemaps and `llms-full.txt` list. One statement each; nothing on
 * a hidden nomination. Replaces the sitemaps' `get_podcast_nomination_votes` and
 * `get_user_activity_metrics` reads.
 */

/** A speaker page is listed when the person is a scraped public figure, or a public KOL. */
const listedSpeaker = or(eq(profiles.profileType, "reserved"), and(eq(profiles.nodeType, "kol"), eq(profiles.isPublic, true)));

/** The ranked shows (a Spotify rank), best first: the podcast sitemap. */
export async function listSitemapPodcasts(db: Db): Promise<{ slug: string; updatedAt: string | null }[]> {
  const rows = await db
    .select({ slug: podcasts.slug, updatedAt: podcasts.updatedAt })
    .from(podcasts)
    .where(isNotNull(podcasts.spotifyRank))
    // The order idx_podcasts_spotify_rank carries, nothing after it: an id tie-break made Postgres sort the table (2026-10-29).
    .orderBy(asc(podcasts.spotifyRank))
    .limit(1000);
  return rows.map((r) => ({ slug: r.slug, updatedAt: iso(r.updatedAt) }));
}

/**
 * Every nomination page by its CANONICAL address (the show's slug and the nominee's profile slug;
 * the handle form redirects, GRO-876), most signatures first: the guest sitemap.
 */
export async function listSitemapGuests(db: Db, { limit = 5000 }: { limit?: number } = {}): Promise<{ podcastSlug: string; nomineeSlug: string }[]> {
  const votes = sql<number>`count(*)`;
  const rows = await db
    .select({ podcastSlug: podcasts.slug, nomineeSlug: profiles.slug })
    .from(ns)
    .innerJoin(podcasts, eq(podcasts.id, ns.podcastId))
    .innerJoin(profiles, eq(profiles.id, ns.nomineeProfileId))
    .where(and(isNotNull(profiles.slug), notHidden(ns.podcastId, ns.nomineeProfileId)))
    .groupBy(podcasts.slug, profiles.slug)
    .orderBy(desc(votes), asc(podcasts.slug), asc(profiles.slug))
    .limit(limit);
  return rows.filter((r): r is { podcastSlug: string; nomineeSlug: string } => Boolean(r.podcastSlug && r.nomineeSlug));
}

/** Listed speakers fans have asked for (a signature on a visible nomination), by profile slug: the speaker sitemap. */
export async function listSitemapSpeakers(db: Db): Promise<{ slug: string; updatedAt: string | null }[]> {
  const rows = await db
    .select({ slug: profiles.slug, updatedAt: profiles.updatedAt })
    .from(profiles)
    .where(
      and(
        isNotNull(profiles.slug),
        listedSpeaker,
        exists(db.select({ one: sql`1` }).from(ns).where(and(eq(ns.nomineeProfileId, profiles.id), notHidden(ns.podcastId, ns.nomineeProfileId)))),
      ),
    )
    .orderBy(asc(profiles.slug));
  return rows.map((r) => ({ slug: r.slug as string, updatedAt: iso(r.updatedAt) }));
}

/** Shows for `llms-full.txt`: ranked first, then the rest. */
export async function listIndexPodcasts(db: Db, { limit = 5000 }: { limit?: number } = {}): Promise<{ slug: string; name: string; description: string | null }[]> {
  return db
    .select({ slug: podcasts.slug, name: podcasts.name, description: podcasts.description })
    .from(podcasts)
    // The order idx_podcasts_spotify_rank carries (asc nulls last), nothing after it: an id tie-break
    // made this top-N a sort of all 2.8M podcasts (2026-10-29 audit).
    .orderBy(sql`${podcasts.spotifyRank} asc nulls last`)
    .limit(limit);
}

/** Listed speakers for `llms-full.txt`, biggest audience first, with their profile slug. */
export async function listIndexSpeakers(db: Db, { limit = 5000 }: { limit?: number } = {}): Promise<{ slug: string | null; handle: string; name: string; bio: string | null }[]> {
  const rows = await db
    .select({ slug: profiles.slug, handle: profiles.xHandle, first: profiles.firstName, last: profiles.lastName, bio: profiles.bio })
    .from(profiles)
    .where(listedSpeaker)
    .orderBy(sql`${profiles.xFollowerCount} desc nulls last`, asc(profiles.id))
    .limit(limit);
  return rows.map((r) => ({ slug: r.slug, handle: bareHandle(r.handle), name: personName(r.first, r.last, r.handle), bio: r.bio }));
}
