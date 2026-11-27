import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { listWatchlist } from "@/services/episodeSaves";

// GET → the signed-in user's episode watchlist. Watchlist is private to the
// owner (deliberately NOT in the public episode-activity route), so this is
// an authed route that only ever returns the requester's own rows.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  let profileId: string;
  try {
    profileId = await getAllAuthUserProfileId(req, supabase);
  } catch (error) {
    console.error("[my-watchlist] auth error", error);
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }
    return res.status(500).json(errorResponse("Internal Server Error"));
  }

  return sendServiceResult(res, await listWatchlist(supabase, profileId));
}
