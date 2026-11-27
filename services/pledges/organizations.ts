import { desc, eq } from "drizzle-orm";
import { organizationSuggestions, verifiedOrganizations } from "@/db/schema";
import type { Db } from "@/db/client";
import type { OrganizationSuggestionPayload } from "@/interfaces/pledge";
import {
  buildOrganizationEnrichment,
  organizationEveryOrgSlug,
  type EnrichableOrganization,
  type OrganizationEnrichmentPatch,
  type OrganizationEnrichmentResult,
} from "@/lib/pledging/enrichOrganization";
import { fetchNonprofitDetails, type EveryOrgNonprofitDetails } from "./everyOrg";
import { nowIso, snakeRow } from "./rows";

/** VERIFIED ORGANIZATIONS AND FANS' SUGGESTIONS (admin): the suggestion queue and the every.org fill. */

export async function createOrganizationSuggestion(
  db: Db,
  profileId: string | null,
  payload: OrganizationSuggestionPayload & { podcastId?: string | null; xHandle?: string | null },
): Promise<Record<string, unknown>> {
  const [row] = await db
    .insert(organizationSuggestions)
    .values({
      submittedByProfileId: profileId,
      podcastId: payload.podcastId ?? null,
      xHandle: payload.xHandle ?? null,
      organizationName: payload.organization_name,
      websiteUrl: payload.website_url,
      reason: payload.reason ?? null,
    })
    .returning();
  return snakeRow(organizationSuggestions, row);
}

export async function fetchOrganizationSuggestions(db: Db): Promise<Record<string, unknown>[]> {
  const rows = await db.select().from(organizationSuggestions).orderBy(desc(organizationSuggestions.createdAt));
  return rows.map((r) => snakeRow(organizationSuggestions, r));
}

export async function reviewOrganizationSuggestion(db: Db, suggestionId: string, status: "approved" | "rejected", reviewerId: string | null): Promise<Record<string, unknown>> {
  const [row] = await db.update(organizationSuggestions).set({ status, reviewedAt: nowIso(), reviewedBy: reviewerId }).where(eq(organizationSuggestions.id, suggestionId)).returning();
  if (!row) throw new Error(`Organization suggestion ${suggestionId} was not found`);
  return snakeRow(organizationSuggestions, row);
}

const isBlank = (value: string | null | undefined): boolean => !value || !value.trim();

function logMiss(row: EnrichableOrganization, reason: string): void {
  console.warn(`[pledging] organization enrichment filled nothing for ${row.name ?? row.id ?? "an organization"}: ${reason}`);
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * FILL AN ORGANIZATION'S PICTURE AND MISSION FROM every.org, WITHOUT EVER OVERWRITING OURS: only
 * empty fields are filled (`buildOrganizationEnrichment`, pure). Every miss is an outcome, logged
 * with its reason; a lookup or write failure never fails the admin action that asked.
 */
export async function enrichVerifiedOrganization(db: Db, row: EnrichableOrganization): Promise<OrganizationEnrichmentResult> {
  const empty: OrganizationEnrichmentPatch = {};
  if (!isBlank(row.image_url) && !isBlank(row.display_description) && !isBlank(row.website_url) && !isBlank(row.backdrop_image_url)) {
    return { outcome: "already-complete", patch: empty };
  }
  const slug = organizationEveryOrgSlug(row);
  if (!slug) {
    logMiss(row, "no every.org slug on the row");
    return { outcome: "no-slug", patch: empty };
  }
  let details: EveryOrgNonprofitDetails | null;
  try {
    details = await fetchNonprofitDetails(slug);
  } catch (error) {
    logMiss(row, `every.org lookup failed: ${describe(error)}`);
    return { outcome: "lookup-failed", patch: empty };
  }
  if (!details) {
    logMiss(row, `every.org has no nonprofit for slug "${slug}"`);
    return { outcome: "not-on-every-org", patch: empty };
  }
  const patch = buildOrganizationEnrichment(row, details);
  if (Object.keys(patch).length === 0) {
    logMiss(row, `every.org holds nothing for the empty fields on slug "${slug}"`);
    return { outcome: "nothing-to-fill", patch };
  }
  if (!row.id) return { outcome: "filled", patch };
  try {
    await db
      .update(verifiedOrganizations)
      .set({
        ...(patch.image_url !== undefined ? { imageUrl: patch.image_url } : {}),
        ...(patch.display_description !== undefined ? { displayDescription: patch.display_description } : {}),
        ...(patch.website_url !== undefined ? { websiteUrl: patch.website_url } : {}),
        ...(patch.backdrop_image_url !== undefined ? { backdropImageUrl: patch.backdrop_image_url } : {}),
        updatedAt: nowIso(),
      })
      .where(eq(verifiedOrganizations.id, row.id));
  } catch (error) {
    logMiss(row, `write failed: ${describe(error)}`);
    return { outcome: "write-failed", patch };
  }
  return { outcome: "filled", patch };
}
