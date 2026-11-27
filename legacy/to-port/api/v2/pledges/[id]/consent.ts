import type { NextApiRequest, NextApiResponse } from "next";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { affirmPledgeConsent } from "@/services/pledges";

function getRequestIp(req: NextApiRequest) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    return forwarded.split(",")[0]?.trim() ?? null;
  }
  return req.socket.remoteAddress ?? null;
}

/** Affirm a draft pledge's terms (v2: the server owns the text). The steps: `services/pledges/affirmPledgeConsent.ts`. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("method_not_allowed", "That request is not supported here."));
  }

  const pledgeId = req.query.id as string;
  if (!pledgeId) {
    return res.status(400).json(errorResponse("pledge_id_required", "We could not tell which pledge this is for."));
  }

  const result = await affirmPledgeConsent(createBackendServiceRoleClient(), {
    pledgeId,
    backer: () => getAuthenticatedProfileId(req),
    body: req.body,
    ipAddress: getRequestIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  });
  return sendServiceResult(res, result);
}
