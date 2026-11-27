import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { NominationFavorite } from "@/interfaces/petition";
import { sendServiceResult } from "@/lib/api/serviceResult";
import {
  addNominationFavorite,
  removeNominationFavorite,
} from "@/services/nominationFavorites";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<NominationFavorite>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  try {
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    const target = {
      profileId: userProfileId,
      podcastId: req.body?.podcast_id,
      identifier: req.body?.identifier,
    };
    const result =
      req.method === "POST"
        ? await addNominationFavorite(supabase, target)
        : await removeNominationFavorite(supabase, target);

    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Error handling nomination favorite:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }

    return res.status(500).json(errorResponse("internal_error"));
  }
}
