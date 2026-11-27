import type { PublicBeneficiaryListResponse, PublicBeneficiaryResponse } from "@/interfaces/pledge";

/**
 * THE PLEDGE STEP'S BENEFICIARY (D4), read on the server with the step (`loadPledgeBeneficiary`)
 * and, after a failed read, again through `loadPledgeBeneficiaryAction`. The fan does not choose
 * it: the server resolves it again at the press and ignores anything the client sends beyond
 * which of the nomination's own causes was picked. `set_by_role` is the only thing that licenses
 * "chosen by the show".
 */

export type NominationBeneficiary = PublicBeneficiaryListResponse;

/** One of the (up to three) causes a fan can pick. */
export type NominationBeneficiaryOption = PublicBeneficiaryResponse;

/**
 * Two failures, kept apart: `unconfigured` is a claim about the nomination (no beneficiary, so
 * no pledges), `unreachable` a claim about us (the read failed; retryable). Telling a fan on a
 * failed read that someone's campaign is closed would be a false claim about a third party.
 * `loading` is only a retry in flight.
 */
export type NominationBeneficiaryState =
  | { status: "loading" }
  | { status: "ready"; beneficiary: NominationBeneficiary }
  | { status: "unconfigured"; message: string }
  | { status: "unreachable"; message: string; retry: () => void };

/** What the server hands the island: the state without the retry (a function cannot cross). */
export type BeneficiaryRead =
  | { status: "ready"; beneficiary: NominationBeneficiary }
  | { status: "unconfigured"; message: string }
  | { status: "unreachable"; message: string };

/** The nomination genuinely has no beneficiary. A claim about configuration. */
export const NO_BENEFICIARY_MESSAGE = "This nomination is not accepting pledges yet.";

/** The read failed. A claim about the request, and retryable. */
export const BENEFICIARY_UNREACHABLE_MESSAGE = "We could not load the pledge details. Please try again.";

/** A beneficiary read's answer: ready with the nomination's beneficiary, or `unconfigured` without one. */
export const beneficiaryReadOf = (beneficiary: NominationBeneficiary | null): BeneficiaryRead =>
  beneficiary ? { status: "ready", beneficiary } : { status: "unconfigured", message: NO_BENEFICIARY_MESSAGE };

/** A failed beneficiary read: never a claim about the campaign. */
export const BENEFICIARY_UNREACHABLE: BeneficiaryRead = { status: "unreachable", message: BENEFICIARY_UNREACHABLE_MESSAGE };

/** Every option, primary first. An older payload without the list is one option. */
export function beneficiaryOptions(beneficiary: NominationBeneficiary | null): NominationBeneficiaryOption[] {
  if (!beneficiary) return [];
  return beneficiary.beneficiaries?.length ? beneficiary.beneficiaries : [beneficiary];
}
