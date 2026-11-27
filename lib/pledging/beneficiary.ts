import type {
  BeneficiaryChosenBy,
  PublicBeneficiaryListResponse,
  PublicBeneficiaryResponse,
  ResolvedBeneficiary,
  VerifiedOrganization,
} from "@/interfaces/pledge";
import { BENEFICIARY_CHOSEN_BY_VALUES } from "@/interfaces/pledge";
import { pledgeRequestErrors } from "@/lib/pledging/errors";

/**
 * WHO RECEIVES THE EARMARKED PORTION (D4): the pure helpers. The resolution itself (the tiers, the
 * S21 eligibility check, the global default) is `services/pledges/beneficiaryReads.ts`.
 */

/**
 * The "Chosen by" a row states. An admin's explicit value wins; a row without one keeps
 * the old reading of `set_by_role`, so a legacy admin row still reads "Chosen by dLogos"
 * and never claims the show chose it.
 */
export function deriveChosenBy(row: {
  chosen_by?: string | null;
  set_by_role?: string | null;
}): BeneficiaryChosenBy {
  if (row.chosen_by && (BENEFICIARY_CHOSEN_BY_VALUES as readonly string[]).includes(row.chosen_by)) {
    return row.chosen_by as BeneficiaryChosenBy;
  }
  return row.set_by_role === "podcaster" ? "show" : "dlogos";
}

export function toPublicBeneficiary(
  beneficiary: ResolvedBeneficiary
): PublicBeneficiaryResponse {
  return {
    organization: {
      id: beneficiary.organization.id,
      // The frozen snapshot, not the live name: this is the organization the
      // consent text will name, and the two must read identically.
      name: beneficiary.organization_name_snapshot,
      // The admin's presentation name, alongside the snapshot rather than instead of it.
      // The card reads `display_name || name`; the consent preimage reads `name`.
      // Absent on a database that has not applied `20260818090000` — the resolver selects
      // `*`, so the column simply is not on the row yet, and the card falls back.
      display_name: beneficiary.organization.display_name ?? null,
      ein: beneficiary.organization_ein_snapshot,
      website_url: beneficiary.organization.website_url,
      display_description: beneficiary.organization.display_description,
      long_description: beneficiary.organization.long_description ?? null,
      social_links: beneficiary.organization.social_links ?? null,
      image_url: beneficiary.organization.image_url ?? null,
      // The cause photograph. Absent on a database that has not applied `20260818100000` —
      // same tolerance as `display_name` above. The card treats null as "paint the
      // gradient", which is a designed state.
      backdrop_image_url: beneficiary.organization.backdrop_image_url ?? null,
    },
    assignment_id: beneficiary.assignment_id,
    set_by_role: beneficiary.set_by_role,
    position: beneficiary.position ?? 1,
    chosen_by: beneficiary.chosen_by ?? deriveChosenBy(beneficiary),
  };
}

/** The primary's fields at the top level (older readers), plus every option. */
export function toPublicBeneficiaryList(
  beneficiaries: ResolvedBeneficiary[]
): PublicBeneficiaryListResponse {
  const options = beneficiaries.map(toPublicBeneficiary);
  return { ...options[0], beneficiaries: options };
}

export function pickBeneficiary(
  beneficiaries: ResolvedBeneficiary[],
  organizationId?: string | null
): ResolvedBeneficiary {
  if (!organizationId) return beneficiaries[0];
  const chosen = beneficiaries.find((b) => b.organization.id === organizationId);
  if (!chosen) {
    throw pledgeRequestErrors.beneficiaryNotOffered(
      `Organization ${organizationId} is not one of this nomination's beneficiaries`
    );
  }
  return chosen;
}
