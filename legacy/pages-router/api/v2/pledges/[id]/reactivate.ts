import type { NextApiRequest, NextApiResponse } from "next";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { reactivatePledge, type ReactivateResponse } from "@/services/pledges";

/** The logic and its docs live in `services/pledges/reactivatePledge.ts` (one implementation, shared with the dashboard's Server Action). */

function getRequestIp(req: NextApiRequest) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0]?.trim() ?? null;
  return req.socket.remoteAddress ?? null;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ReactivateResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res
      .status(405)
      .json(errorResponse("method_not_allowed", "That request is not supported here."));
  }

  const pledgeId = req.query.id as string;
  if (!pledgeId) {
    return res
      .status(400)
      .json(errorResponse("pledge_id_required", "We could not tell which pledge this is for."));
  }

  let profileId: string;
  try {
    profileId = await getAuthenticatedProfileId(req);
  } catch (error) {
    console.error("Failed to reactivate pledge:", error);
    return res.status(500).json(errorResponse("reactivation_failed", "We could not restart your pledge. Please try again."));
  }
  const result = await reactivatePledge(createBackendServiceRoleClient(), {
    profileId,
    pledgeId,
    ipAddress: getRequestIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  });
  return res.status(result.status).json(result.body);
}
