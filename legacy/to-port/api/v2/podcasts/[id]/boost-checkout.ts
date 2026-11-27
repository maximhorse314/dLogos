import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient, createBackendSupabaseClient } from "@/services/backendAuthService";
import { errorResponse } from "@/utils/apiHelpers";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { getStripe } from "@/lib/pledging/stripe";
import { getBaseUrl } from "@/utils/url-helpers";
import { startBoostCheckout, type BoostCheckoutResponse } from "@/services/nominationBoosts";

/** Start a boost (a pending row, then a Stripe Checkout Session): `services/nominationBoosts/checkout.ts`. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<BoostCheckoutResponse | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: false,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const podcastId = req.query.id as string;
  if (!podcastId) {
    return res.status(400).json(errorResponse("Podcast ID is required"));
  }

  // The redirect host is the inbound request's, so a boost from a preview returns to that preview.
  const forwardedHost = (req.headers["x-forwarded-host"] as string | undefined) || req.headers.host;
  const forwardedProto =
    (req.headers["x-forwarded-proto"] as string | undefined) || (forwardedHost?.includes("localhost") ? "http" : "https");

  const result = await startBoostCheckout(createBackendServiceRoleClient(), getStripe, {
    podcastId,
    body: req.body,
    authProfile: () => getAllAuthUserProfileId(req, createBackendSupabaseClient(req)),
    requestBaseUrl: forwardedHost ? `${forwardedProto}://${forwardedHost}` : getBaseUrl(),
  });
  return sendServiceResult(res, result);
}
