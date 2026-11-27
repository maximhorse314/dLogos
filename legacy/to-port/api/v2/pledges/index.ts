import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { listUserPledges } from "@/lib/pledging/service";
import type { PledgeContract } from "@/interfaces/pledge";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PledgeContract[] | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const profileId = await getAuthenticatedProfileId(req);
    const pledges = await listUserPledges(createBackendServiceRoleClient(), profileId);
    return res.status(200).json(successResponse(pledges));
  } catch (error) {
    console.error("Failed to fetch user pledges:", error);
    return res.status(500).json(errorResponse("Failed to fetch user pledges"));
  }
}
