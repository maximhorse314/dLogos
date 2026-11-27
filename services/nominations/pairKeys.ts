import { eq, sql } from "drizzle-orm";
import { podcasts, profiles } from "@/db/schema";
import type { NominationIds, NominationKeys, NominationPair } from "./types";

/** A nomination as a caller names it: by the ids it holds (an action, a write) or by the page's two slugs. */
export type NominationRef = NominationIds | NominationPair;

/**
 * The pair's ids as a builder filters on them (`NominationKeys`). Ids in hand pass through. Slugs become
 * two scalar subqueries on the unique slug indexes, resolved inside the statement that uses them (each an
 * InitPlan run once), so a page read keyed by slugs needs no earlier round trip for its ids: every page
 * bundle starts in the request's first wave.
 */
export function nominationKeys(ref: NominationRef): NominationKeys {
  if ("podcastId" in ref) return { podcastId: ref.podcastId, nomineeProfileId: ref.nomineeProfileId };
  return {
    podcastId: sql`(select ${podcasts.id} from ${podcasts} where ${eq(podcasts.slug, ref.podcastSlug)})`,
    nomineeProfileId: sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, ref.nomineeSlug)})`,
  };
}

/** The ref as a cache key's primitives: the two slugs or the two ids, never both. */
export const refKey = (ref: NominationRef): string => ("podcastId" in ref ? `ids:${ref.podcastId}:${ref.nomineeProfileId}` : `slugs:${ref.podcastSlug}:${ref.nomineeSlug}`);
