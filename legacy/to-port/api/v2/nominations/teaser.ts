import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { loadTeaserNominations } from "@/services/nominateTeaser";

/**
 * GET /api/v2/nominations/teaser
 *
 * The pairs the nominate pair stage's empty sockets rotate through: hand-picked
 * well-known people (constants/nominateTeaser.ts), each on a show they are
 * really nominated on in this database. Public, no parameters, and the same
 * answer for every visitor, so it is CDN-cached; a new vote moves nothing a
 * visitor can see here except a count, which can lag by the cache window.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, { allowedMethods: ["GET", "OPTIONS"] });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  try {
    // Service role, like the other public nomination reads: signatures are RLS'd.
    const nominations = await loadTeaserNominations(createBackendServiceRoleClient());
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
    return res.status(200).json(successResponse(nominations));
  } catch (error) {
    console.error("[nominations/teaser] failed to load", error);
    return res
      .status(500)
      .json(errorResponse("teaser_load_failed", "Couldn't load suggested nominations."));
  }
}
