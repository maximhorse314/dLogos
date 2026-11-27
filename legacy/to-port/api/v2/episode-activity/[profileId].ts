import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";

const QuerySchema = z.object({ profileId: z.string().uuid("Invalid profile ID") });

// Public: favorites + written reviews for a profile page. Watchlist is
// intentionally NOT exposed here (private to the owner).
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(errorResponse("Invalid profile ID"));
  }
  const profileId = queryResult.data.profileId;
  const supabase = createBackendServiceRoleClient();

  const [favoritesResult, ratingsResult, notesResult] = await Promise.all([
    supabase
      .from("episode_saves")
      .select(
        "created_at, episode:episodes(id, slug, title, image_url, podcast:podcasts(slug, name, image_url))"
      )
      .eq("profile_id", profileId)
      .eq("kind", "favorite")
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("episode_ratings")
      .select(
        "stars, review, created_at, episode:episodes(id, slug, title, podcast:podcasts(slug, name))"
      )
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .limit(12),
    // Notes = the profile's public episode comments (already public content).
    supabase
      .from("episode_comments")
      .select(
        "content, timestamp_ms, created_at, episode:episodes(id, slug, title, image_url, podcast:podcasts(slug, name, image_url))"
      )
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  if (favoritesResult.error || ratingsResult.error || notesResult.error) {
    console.error(
      "[episode-activity] failed for profile",
      profileId,
      favoritesResult.error || ratingsResult.error || notesResult.error
    );
    return res.status(500).json(errorResponse("Failed to load episode activity"));
  }

  return res.status(200).json(
    successResponse({
      favorites: favoritesResult.data ?? [],
      ratings: ratingsResult.data ?? [],
      notes: notesResult.data ?? [],
    })
  );
}
