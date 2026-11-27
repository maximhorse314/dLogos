import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { readStored } from "@/services/spin/store";

/**
 * The Spin cards admins have generated since the committed pool was built
 * (app_configs row `spin_generated_pool`). Public and read-only: the page
 * merges them into its pool on load.
 *
 * Read with the service role because app_configs grants nothing to anon (d6),
 * and only this one row is returned.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const security = await withPublicReadApi(req, res, { allowedMethods: ["GET", "OPTIONS"] });
  if (!security || !("success" in security) || !security.success) return;
  try {
    const stored = await readStored(createBackendServiceRoleClient());
    // Short CDN cache: a new batch shows up within a minute without every visit hitting the database.
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json(successResponse(stored));
  } catch (e) {
    console.error("[spin-pool] read failed", e);
    return res.status(500).json(errorResponse("SPIN_POOL_READ_FAILED", "Couldn't load the newest pairings. The spinner still works with the rest."));
  }
}
