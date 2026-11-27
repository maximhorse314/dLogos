/**
 * GET /api/v2/share-image/prewarm?url={shareUrl}
 *
 * Pre-warms the Vercel edge cache for a share URL by fetching it
 * server-side with a bot User-Agent.
 *
 * When a user shares a link, this fires before the share window opens.
 * By the time the social media crawler arrives, the SSR response is
 * already cached at the edge with the correct og:image.
 *
 * Fire-and-forget — client doesn't need to await the response.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";

const ALLOWED_DOMAINS = [
  "dlogos.xyz",
  "www.dlogos.xyz",
  "localhost:3002",
  "127.0.0.1:3002",
];

function isAllowedDomain(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ALLOWED_DOMAINS.some(
      (d) => parsed.host === d || parsed.hostname === d.split(":")[0]
    );
  } catch {
    return false;
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const { url } = req.query;
  if (!url || typeof url !== "string") {
    return res.status(400).json(errorResponse("url query param is required"));
  }

  if (!isAllowedDomain(url)) {
    return res.status(400).json(errorResponse("URL domain not allowed"));
  }

  // Fire the prewarm fetch in the background — don't block the response
  fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "Twitterbot/1.0",
    },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => {
    // Ignore errors — prewarm is best-effort
  });

  return res.status(200).json(successResponse({ success: true }));
}
