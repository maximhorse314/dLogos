import { and, asc, eq, not, or, sql } from "drizzle-orm";
import { exploreFeaturedNominations as pins, nominationSignatures as ns, podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonRows } from "@/db/bundle";
import { renderableImage } from "@/lib/images/renderable";
import { bareHandle } from "@/services/profiles/identity";
import { personName, podcastColumns, toPodcastRef, type PodcastCols } from "./rows";
import type { FeaturedNomination } from "./types";

/**
 * The admin-pinned nominations (`explore_featured_nominations`) in position order, each with its
 * show, its nominee's profile (a reserved or KOL profile holding the handle) and its signature
 * count. One statement (the one featured read, `featuredNominationsQuery`). A pin whose nomination is
 * hidden (`page_config.hidden`, matched on the pin's handle) is left out: its page is a 404 for visitors.
 */
export async function listFeaturedNominations(db: Db): Promise<FeaturedNomination[]> {
  return ((await featuredNominationsQuery(db)) as RawFeaturedNomination[]).map(toFeaturedNomination);
}

/** `listFeaturedNominations`' builder (unawaited, `jsonFields`), for a bundle (`featuredJson`) or the runner. */
export function featuredNominationsQuery(db: Db) {
  const handle = sql<string>`lower(regexp_replace(${pins.xHandle}, '^@', ''))`;
  const hidden = sql`exists (select 1 from ${meta} join ${profiles} hidden_nominee on hidden_nominee.id = ${meta.nomineeProfileId} where ${meta.podcastId} = ${pins.podcastId} and lower(regexp_replace(hidden_nominee.x_handle, '^@', '')) = ${handle} and ${meta.pageConfig} @> '{"hidden": true}'::jsonb)`;
  return db
    .select(
      jsonFields({
        position: pins.position,
        xHandle: pins.xHandle,
        ...podcastColumns,
        nomineeSlug: profiles.slug,
        nomineeFirst: profiles.firstName,
        nomineeLast: profiles.lastName,
        nomineeImage: profiles.imageUrl,
        votes: sql<number>`(select count(*)::int from ${ns} where ${ns.podcastId} = ${pins.podcastId} and lower(regexp_replace(${ns.xHandle}, '^@', '')) = ${handle})`,
      }),
    )
    .from(pins)
    .innerJoin(podcasts, eq(podcasts.id, pins.podcastId))
    .leftJoin(profiles, and(eq(profiles.xHandle, sql`'@' || ${handle}`), or(eq(profiles.profileType, "reserved"), eq(profiles.nodeType, "kol"))))
    .where(not(hidden))
    .orderBy(asc(pins.position));
}

/** The pinned nominations as one JSON column, in position order, for a bundle; map each row with `toFeaturedNomination`. */
export const featuredJson = (db: Db) => jsonRows<RawFeaturedNomination>(featuredNominationsQuery(db), sql`s."position"`);

type RawFeaturedNomination = PodcastCols & {
  position: number;
  xHandle: string;
  nomineeSlug: string | null;
  nomineeFirst: string | null;
  nomineeLast: string | null;
  nomineeImage: string | null;
  votes: unknown;
};

export function toFeaturedNomination(row: RawFeaturedNomination): FeaturedNomination {
  return {
    position: row.position,
    xHandle: bareHandle(row.xHandle),
    podcast: toPodcastRef(row),
    nominee: row.nomineeSlug
      ? { slug: row.nomineeSlug, name: personName(row.nomineeFirst, row.nomineeLast, row.xHandle), imageUrl: renderableImage(row.nomineeImage, "person") }
      : null,
    votes: Number(row.votes),
  };
}
