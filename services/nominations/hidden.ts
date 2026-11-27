import { and, eq, sql, type SQLWrapper } from "drizzle-orm";
import { podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import type { HiddenPair } from "./types";

/**
 * HIDDEN PAIRS LIVE IN SQL (service map X4). An admin hides a nomination with
 * `page_config.hidden` (JSON `true`, the rule the gate 404s on); a hidden one is left out of every
 * public list and count. Every Drizzle read puts this in its `where`. Indexed on the metadata's
 * (podcast_id, nominee_profile_id).
 */
export const notHidden = (podcastId: SQLWrapper, nomineeProfileId: SQLWrapper) =>
  sql`not exists (select 1 from ${meta} where ${meta.podcastId} = ${podcastId} and ${meta.nomineeProfileId} = ${nomineeProfileId} and ${meta.pageConfig} @> '{"hidden": true}'::jsonb)`;

/**
 * THE HIDDEN PAIRS (builder): every hidden pair with both slugs, for the reads SQL cannot filter yet
 * (an RPC, a search index, Spin's committed pool), whose callers drop these pairs afterwards; one show's
 * with `podcastId`. Rows map
 * with `toHiddenPair`, awaited or inside a bundle. Transitional: deleted once those reads are on Drizzle.
 */
export function hiddenPairsQuery(db: Db, { podcastId }: { podcastId?: IdRef } = {}) {
  return db
    .select(jsonFields({ podcastId: meta.podcastId, podcastSlug: podcasts.slug, nomineeProfileId: meta.nomineeProfileId, nomineeSlug: profiles.slug }))
    .from(meta)
    .leftJoin(podcasts, eq(podcasts.id, meta.podcastId))
    .leftJoin(profiles, eq(profiles.id, meta.nomineeProfileId))
    .where(and(sql`${meta.pageConfig} @> '{"hidden": true}'::jsonb`, podcastId ? eq(meta.podcastId, podcastId) : undefined));
}

export function toHiddenPair(r: Record<"podcastId" | "podcastSlug" | "nomineeProfileId" | "nomineeSlug", unknown>): HiddenPair {
  return {
    podcastId: r.podcastId as string,
    podcastSlug: (r.podcastSlug as string | null) ?? null,
    nomineeProfileId: r.nomineeProfileId as string,
    nomineeSlug: (r.nomineeSlug as string | null) ?? null,
  };
}

/** Every hidden pair, with both slugs (`hiddenPairsQuery`): one statement. */
export async function listHiddenPairs(db: Db): Promise<HiddenPair[]> {
  return (await hiddenPairsQuery(db)).map(toHiddenPair);
}
