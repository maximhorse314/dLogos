import type { NextApiRequest, NextApiResponse } from "next";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { revokePledge, type CancelLaterResponse } from "@/services/pledges";

/** The logic and its docs live in `services/pledges/revokePledge.ts` (one implementation, shared with the dashboard's Server Action). */

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<CancelLaterResponse>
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
  } catch {
    // Its own branch, and a 401 rather than the 400 the old catch-all produced: a signed-out
    // caller needs to sign in, which is a different instruction from anything below.
    return res
      .status(401)
      .json(errorResponse("authentication_required", "Please sign in to manage your pledge."));
  }

  const result = await revokePledge(createBackendServiceRoleClient(), { profileId, pledgeId });
  return res.status(result.status).json(result.body);
}
