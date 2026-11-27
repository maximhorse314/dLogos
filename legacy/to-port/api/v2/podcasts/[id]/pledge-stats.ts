import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import type { PledgeStats } from "@/interfaces/pledge";
import { getPublicPledgeStats } from "@/services/pledgeStats";
import { sendServiceResult } from "@/lib/api/serviceResult";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PledgeStats | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const result = await getPublicPledgeStats(createBackendServiceRoleClient(), {
    podcastId: req.query.id as string,
    nomineeProfileId: req.query.nominee_profile_id as string | undefined,
    // A handle or a slug, despite the parameter's name.
    handleOrSlug: req.query.x_handle as string | undefined,
  });
  return sendServiceResult(res, result);
}
