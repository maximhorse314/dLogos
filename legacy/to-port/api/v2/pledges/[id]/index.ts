import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { fetchUserPledgeDetail } from "@/lib/pledging/service";
import type { PledgeContract, PledgeEvent, PledgeTransaction } from "@/interfaces/pledge";

interface PledgeDetailResponse {
  pledge: PledgeContract;
  transactions: PledgeTransaction[];
  events: PledgeEvent[];
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PledgeDetailResponse | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const pledgeId = req.query.id as string;
  if (!pledgeId) {
    return res.status(400).json(errorResponse("Pledge ID is required"));
  }

  try {
    const profileId = await getAuthenticatedProfileId(req);
    const detail = await fetchUserPledgeDetail(createBackendServiceRoleClient(), profileId, pledgeId);
    return res.status(200).json(successResponse(detail));
  } catch (error) {
    console.error("Failed to fetch pledge detail:", error);
    return res.status(500).json(errorResponse("Failed to fetch pledge detail"));
  }
}
