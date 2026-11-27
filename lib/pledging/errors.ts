import { AppError } from "@/lib/errors";

/**
 * The engine's deterministic refusals as `AppError`s: the code only (its status and default
 * sentence are the registry's, `lib/errors/pledging.ts`), with any developer detail in `details`.
 * Trying again gives the identical answer every time, so none of them is a 500 and none says "try
 * again". Kept as one factory so the call sites read as the rule they enforce.
 */
export const pledgeRequestErrors = {
  podcastNotFound: () => new AppError("podcast_not_found"),
  pledgingNotEnabled: () => new AppError("pledge_not_enabled_for_podcast"),
  /** R1: an admin closed pledging for this nomination (its own code: `pledge_not_enabled_for_podcast` is show-wide). */
  pledgingClosed: (podcastId: string, nomineeProfileId: string | null) =>
    new AppError("pledging_closed", { details: { podcastId, nomineeProfileId } }),
  /** The backer already holds this nomination's active slot: refused before a card is taken. */
  activePledgeExists: () => new AppError("active_pledge_exists"),
  nomineeNotFound: () => new AppError("nominee_not_found"),
  organizationUnavailable: () => new AppError("organization_unavailable"),
  /** No usable beneficiary for this nomination (D4); `detail` says which and stays server-side. */
  noBeneficiary: (detail?: string) => new AppError("pledge_no_beneficiary", detail ? { details: { detail } } : {}),
  /** The client named a cause that is not one of this nomination's: refused, never swapped. */
  beneficiaryNotOffered: (detail?: string) => new AppError("pledge_beneficiary_not_offered", detail ? { details: { detail } } : {}),
  pledgeNotFound: () => new AppError("pledge_not_found"),
  /** D6: the action picks the sentence by `details.state` (`revocationUnavailableMessage`). */
  revocationNotAvailable: (conditionalStatus: string) => new AppError("revocation_not_available", { details: { state: conditionalStatus } }),
  amountOutOfRange: () => new AppError("pledge_amount_out_of_range"),
  /** P5-R2: vote first; the one refusal on the pledge route a fan can clear in a single action. */
  voteRequired: () => new AppError("pledge_vote_required"),
  /** No nominee in the request, so no nomination and no vote to check (show-level pledges are not offered). */
  nomineeRequired: () => new AppError("pledge_nominee_required"),
} as const;
