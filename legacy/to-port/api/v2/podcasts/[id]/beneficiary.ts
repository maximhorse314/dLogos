import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import type { PublicBeneficiaryListResponse } from "@/interfaces/pledge";
import { getNominationBeneficiaries } from "@/services/pledges";

/**
 * Who the earmarked portion goes to, for the pledge card (D4, read half; public, not gated by the
 * pledge kill-switches: see pages/api/v2/pledges/[id]/__tests__/ungated-paths.test.ts). The read:
 * `services/pledges/beneficiary.ts`.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PublicBeneficiaryListResponse | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const podcastId = req.query.id as string;
  if (!podcastId) {
    return res.status(400).json(errorResponse("podcast_id_required", "We could not tell which show this is for."));
  }

  const result = await getNominationBeneficiaries(createBackendServiceRoleClient(), {
    podcastId,
    nomineeProfileId: req.query.nominee_profile_id as string | undefined,
    nomineeIdentifier: req.query.nominee_x_handle as string | undefined,
  });
  return sendServiceResult(res, result);
}
