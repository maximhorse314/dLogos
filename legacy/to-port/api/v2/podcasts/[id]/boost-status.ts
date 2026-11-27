import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { getBoostStatus, type BoostStatusResponse } from "@/services/nominationBoosts";

/** Has the webhook recorded this boost as paid yet? Public by design: `services/nominationBoosts/status.ts`. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<BoostStatusResponse | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const result = await getBoostStatus(createBackendServiceRoleClient(), {
    podcastId: req.query.id as string,
    boostId: req.query.boost_id as string | undefined,
  });
  return sendServiceResult(res, result);
}
