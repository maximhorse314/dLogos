import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import type { PledgeStatusResponse } from "@/interfaces/pledge";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { getPledgeStatus } from "@/services/pledges";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

/** Where the caller's own pledge stands, reconciled with Stripe: `services/pledges/pledgeStatus.ts`. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PledgeStatusResponse | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("method_not_allowed", "That request is not supported here."));
  }

  const pledgeId = req.query.pledge_id as string;
  if (!pledgeId) {
    return res
      .status(400)
      .json(errorResponse("pledge_id_required", "We could not tell which pledge this is for."));
  }

  const result = await getPledgeStatus(createBackendServiceRoleClient(), stripe, {
    pledgeId,
    backer: () => getAuthenticatedProfileId(req),
  });
  return sendServiceResult(res, result);
}
