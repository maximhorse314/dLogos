// services/seeding/taxonomy.ts
//
// "Does this page still need its categories/tags seeded, and with which section?"
// One answer for every caller: the App Router pages (asked during SSR, so a crawler's
// first visit is enough to get the page tagged before the next one), the suggest
// dialog (`autoseedMissing`) and a new vote (`missingTaxonomyAfterVote`). Each returns
// the ops-runner `/seeding/ensure` body; the caller sends it from its `effects` / `after()`
// (service map X3: services never fire work).

import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcastNominationMetadata, podcasts, profiles } from "@/db/schema";
import { isTaxonomySatisfied } from "@/constants/taxonomy";
import type { submitSeedingEnsure } from "@/services/opsRunner";

type Taxonomy = readonly unknown[] | null | undefined;

/** The subject of a page, with the taxonomy the page already read. */
export type TaxonomySubject =
  | { scope: "podcast"; podcastId: string; categories: Taxonomy; tags: Taxonomy }
  /** A nomination stores tags only; its categories are derived from the show and the guest. */
  | { scope: "nomination"; podcastId: string; profileId: string; xHandle?: string | null; tags: Taxonomy }
  | { scope: "speaker"; profileId: string; categories: Taxonomy; tags: Taxonomy };

export type TaxonomySection = "categories" | "nomination_tags" | "speaker_categories";

/** The seeding section that fills the subject's missing categories/tags, or null when none are missing. */
export function missingTaxonomySection(subject: TaxonomySubject): TaxonomySection | null {
  switch (subject.scope) {
    case "podcast":
      return isTaxonomySatisfied(subject.categories, subject.tags) ? null : "categories";
    case "nomination":
      return (subject.tags?.length ?? 0) > 0 ? null : "nomination_tags";
    case "speaker":
      return isTaxonomySatisfied(subject.categories, subject.tags) ? null : "speaker_categories";
  }
}

export type SeedingEnsureBody = Parameters<typeof submitSeedingEnsure>[0];

/** The ensure body that seeds one nomination's tags. */
export function nominationTagsSeedRequest(podcastId: string, profileId: string, xHandle?: string | null): SeedingEnsureBody {
  return {
    scopes: ["nomination"],
    podcast_id: podcastId,
    profile_id: profileId,
    x_handle: xHandle ?? undefined,
    sections: ["nomination_tags"],
  };
}

/**
 * The POST /seeding/ensure body that seeds only the subject's missing taxonomy, or null
 * when nothing is missing. `sections` is always named: an unscoped ensure would also seed
 * why_this_matters, media, updates and catalysts, which a page view must never trigger.
 */
export function taxonomySeedRequest(subject: TaxonomySubject): SeedingEnsureBody | null {
  const section = missingTaxonomySection(subject);
  if (!section) return null;
  switch (subject.scope) {
    case "podcast":
      return { scopes: ["podcast"], podcast_id: subject.podcastId, sections: [section] };
    case "nomination":
      return nominationTagsSeedRequest(subject.podcastId, subject.profileId, subject.xHandle);
    case "speaker":
      return { scopes: ["speaker"], profile_id: subject.profileId, sections: [section] };
  }
}

/**
 * After a NEW vote: the ensure bodies that seed whatever categories/tags the nomination, its show
 * and its guest are missing (empty when nothing is). The existence check lives here, not in
 * ops-runner: `/seeding/ensure` seeds an explicitly named section whether or not it has data, so
 * sending on every vote would regenerate taxonomy that is already there (docs/tech-debt.md,
 * 2026-10-03). A nomination with no metadata row yet has no tags; a show or guest row that is not
 * there decides nothing.
 */
export async function missingTaxonomyAfterVote(
  db: Db,
  vote: { podcastId: string; nomineeProfileId: string; xHandle?: string | null },
): Promise<SeedingEnsureBody[]> {
  const [[podcast], [nominee], [metadata]] = await Promise.all([
    db.select({ categories: podcasts.categories, tags: podcasts.tags }).from(podcasts).where(eq(podcasts.id, vote.podcastId)).limit(1),
    db.select({ categories: profiles.categories, tags: profiles.tags }).from(profiles).where(eq(profiles.id, vote.nomineeProfileId)).limit(1),
    db
      .select({ tags: podcastNominationMetadata.tags })
      .from(podcastNominationMetadata)
      .where(and(eq(podcastNominationMetadata.podcastId, vote.podcastId), eq(podcastNominationMetadata.nomineeProfileId, vote.nomineeProfileId)))
      .limit(1),
  ]);
  const subjects: TaxonomySubject[] = [];
  if (podcast) subjects.push({ scope: "podcast", podcastId: vote.podcastId, categories: podcast.categories, tags: podcast.tags });
  if (nominee) subjects.push({ scope: "speaker", profileId: vote.nomineeProfileId, categories: nominee.categories, tags: nominee.tags });
  subjects.push({ scope: "nomination", podcastId: vote.podcastId, profileId: vote.nomineeProfileId, xHandle: vote.xHandle, tags: metadata?.tags });
  return subjects.flatMap((subject) => {
    const request = taxonomySeedRequest(subject);
    return request ? [request] : [];
  });
}
