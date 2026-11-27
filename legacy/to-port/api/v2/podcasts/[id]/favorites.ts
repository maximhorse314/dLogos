import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { z } from "zod";
import { PodcastFavorite } from "@/interfaces/podcast"; 
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { addPodcastFavorite, removePodcastFavorite } from "@/services/podcastFavorites";
import { sendServiceResult } from "@/lib/api/serviceResult";

// Schema for validating query parameters
const PodcastFavoriteQuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID format"),
  userId: z.string().uuid("Invalid user ID format").optional()
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastFavorite | PodcastFavorite[] | null>>
) {
  const { method } = req;
  
  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }
  
  const supabase = createBackendSupabaseClient(req);

  // Validate query parameters
  let podcastId: string;
  let userId: string | undefined;
  const validationResult = PodcastFavoriteQuerySchema.safeParse(req.query);
  
  if (!validationResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${validationResult.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }
  
  podcastId = validationResult.data.id;
  userId = validationResult.data.userId;

  if (method === "GET") {
    try {
      // Verify podcast exists
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id")
        .eq("id", podcastId)
        .single();

      if (podcastError) {
        return res.status(404).json(
          errorResponse("Podcast not found")
        );
      }

      // If userId is provided, check if that user has favorited the podcast
      if (userId) {
        // Verify user profile exists
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("id")
          .eq("id", userId)
          .single();
        
        if (profileError || !profile) {
          return res.status(404).json(
            errorResponse("User profile not found")
          );
        }

        const { data: favorite, error } = await supabase
          .from("podcast_favorites")
          .select("*")
          .eq("podcast_id", podcastId)
          .eq("profile_id", userId)
          .single();

        if (error && error.code !== "PGRST116") {
          console.error("[podcasts/[id]/favorites] fetch favorite failed", error);
          return res.status(500).json(
            errorResponse("fetch_favorite_failed", "Couldn't fetch favorite. Please try again.")
          );
        }

        return res.status(200).json(
          successResponse(favorite)
        );
      } else {
        // If no userId provided, return all favorites for this podcast
        const { data: favorites, error: favoritesError } = await supabase
          .from("podcast_favorites")
          .select("*")
          .eq("podcast_id", podcastId);
        
        if (favoritesError) {
          console.error("[podcasts/[id]/favorites] fetch favorites failed", favoritesError);
          return res.status(500).json(
            errorResponse("fetch_favorites_failed", "Couldn't fetch favorites. Please try again.")
          );
        }

        return res.status(200).json(
          successResponse(favorites as PodcastFavorite[])
        );
      }

    } catch (error) {
      console.error("Error fetching favorite:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "POST" || method === "DELETE") {
    try {
      const userProfileId = await getAllAuthUserProfileId(req, supabase);
      const target = { podcastId, profileId: userProfileId };
      return sendServiceResult(res, method === "POST" ? await addPodcastFavorite(supabase, target) : await removePodcastFavorite(supabase, target));
    } catch (error) {
      console.error(method === "POST" ? "Error adding favorite:" : "Error removing favorite:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
      }

      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }
}
