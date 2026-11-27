import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PublicBeneficiaryListResponse } from "@/interfaces/pledge";
import { toPublicBeneficiaryList } from "@/lib/pledging/beneficiary";
import { isAppError } from "@/lib/errors";
import { resolveBeneficiaries } from "./beneficiaryReads";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * WHO THE EARMARKED PORTION GOES TO (D4, read half): the nomination's beneficiaries as the
 * pledge step's card shows them. Public and NOT GATED by the pledge kill-switches (a read gates
 * nobody). The nominee is a person: a profile id, else a profile slug (an unresolvable slug is
 * "none" rather than the show's default; the X handle is never an identity). `null` is the answer "this nomination takes no pledges
 * yet" (no beneficiary, an unknown guest, a malformed show id); a failed read throws.
 */
export async function getNominationBeneficiaries(
  db: Db,
  input: { podcastId: string; nomineeProfileId?: string | null; nomineeSlug?: string | null },
): Promise<PublicBeneficiaryListResponse | null> {
  if (!UUID_PATTERN.test(input.podcastId)) return null;
  let nomineeProfileId = input.nomineeProfileId?.trim() || null;
  const slug = input.nomineeSlug?.trim() || null;
  if (!nomineeProfileId && slug) {
    const [bySlug] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.slug, slug.toLowerCase())).limit(1);
    nomineeProfileId = bySlug?.id ?? null;
    if (!nomineeProfileId) return null;
  }
  try {
    return toPublicBeneficiaryList(await resolveBeneficiaries(db, input.podcastId, nomineeProfileId));
  } catch (error) {
    if (isAppError(error) && error.code === "pledge_no_beneficiary") return null;
    throw error;
  }
}
