import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import type { VerifiedOrganization } from "@/interfaces/pledge";
import { fetchVerifiedOrganizations } from "@/lib/pledging/service";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<VerifiedOrganization[] | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const organizations = await fetchVerifiedOrganizations(createBackendServiceRoleClient());
    return res.status(200).json(successResponse(organizations));
  } catch (error) {
    console.error("Failed to fetch verified organizations:", error);
    return res.status(500).json(errorResponse("Failed to fetch verified organizations"));
  }
}
