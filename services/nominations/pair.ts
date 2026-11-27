import { eq } from "drizzle-orm";
import { podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { resolvePerson } from "@/services/profiles/resolve";
import type { ResolvedPair } from "./types";

/**
 * THE PAIR RESOLVER (service map X9): the show by id or slug and the person a URL or a request
 * names (`profiles.resolvePerson`: slug, else handle, else id). Null when either is unknown; a pair
 * needs no signature to resolve (an admin may write a page's details before its first vote).
 */
export async function resolvePair(db: Db, input: { podcastId?: string; podcastSlug?: string; nominee: string }): Promise<ResolvedPair | null> {
  if (!input.podcastId && !input.podcastSlug) throw new AppError("invalid_input", { details: { podcast: "required" } });
  // The show and the person side by side: neither waits for the other (one wave of round trips).
  const [[show], nominee] = await Promise.all([
    db
      .select({ id: podcasts.id, slug: podcasts.slug })
      .from(podcasts)
      .where(input.podcastId ? eq(podcasts.id, input.podcastId) : eq(podcasts.slug, input.podcastSlug!))
      .limit(1),
    resolvePerson(db, input.nominee),
  ]);
  if (!show || !nominee) return null;
  return { podcastId: show.id, podcastSlug: show.slug, nomineeProfileId: nominee.id, nominee };
}
