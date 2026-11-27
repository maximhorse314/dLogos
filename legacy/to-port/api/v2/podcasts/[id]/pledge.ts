import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { errorResponse } from "@/utils/apiHelpers";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { preparePledge } from "@/services/pledges";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

function getRequestIp(req: NextApiRequest) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    return forwarded.split(",")[0]?.trim() ?? null;
  }
  return req.socket.remoteAddress ?? null;
}

/** Prepare a pledge: save a card, capture nothing. The steps and their order: `services/pledges/preparePledge.ts`. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PreparedPledgeIntent | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("method_not_allowed", "That request is not supported here."));
  }

  const podcastId = req.query.id as string;
  if (!podcastId) {
    return res.status(400).json(errorResponse("podcast_id_required", "We could not tell which show this is for."));
  }

  const result = await preparePledge(createBackendServiceRoleClient(), stripe, {
    podcastId,
    backer: () => getAuthenticatedProfileId(req).catch(() => null),
    body: req.body,
    ipAddress: getRequestIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  });
  return sendServiceResult(res, result);
}
