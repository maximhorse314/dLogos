import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { listFavoritePodcasts, type FavoritePodcastsPage } from "@/services/podcastFavorites";
import { errorResponse } from "@/utils/apiHelpers";
import { UserFavoritesQuerySchema } from "@/schemas/podcast";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<FavoritePodcastsPage>>
) {
  // Apply security for public user favorites access
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  const supabase = createBackendSupabaseClient(req);

  const validationResult = UserFavoritesQuerySchema.safeParse(req.query);

  if (!validationResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${validationResult.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }

  const { userId, page, limit } = validationResult.data;

  try {
    return sendServiceResult(res, await listFavoritePodcasts(supabase, { profileId: userId, page, limit }));
  } catch (error) {
    console.error("Error fetching favorited podcasts:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
