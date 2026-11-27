import { createBackendSupabaseClient } from "@/services/backendAuthService";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";

// ============================================================================
// Admin: Get Pending Media for Moderation
// GET: Returns all pending media submissions across all nominations
// ============================================================================

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Get current user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return res.status(401).json(errorResponse("Authentication required"));
    }

    // Check if user is admin (dLogos email)
    const { data: profile } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", user.id)
      .single();

    if (!profile?.email || !isDLogosEmail(profile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // Fetch pending media with related data
    const { data: pendingMedia, error: mediaError } = await supabase
      .from("podcast_nomination_media")
      .select(`
        id,
        podcast_id,
        x_handle,
        asset_url,
        description,
        media_type,
        platform,
        creator_id,
        created_at
      `)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (mediaError) {
      console.error("Error fetching pending media:", mediaError);
      return res.status(500).json(errorResponse("pending_media_fetch_failed", "Couldn't load pending media. Please try again."));
    }

    // Enrich with podcast, nominee, and creator data
    const enrichedMedia = await Promise.all(
      (pendingMedia || []).map(async (media) => {
        // Get podcast data
        const { data: podcast } = await supabase
          .from("podcasts")
          .select("name, slug")
          .eq("id", media.podcast_id)
          .single();

        // Get nominee data (from profiles)
        const { data: nominee } = await supabase
          .from("profiles")
          .select("first_name, last_name")
          .eq("x_handle", `@${media.x_handle.replace(/^@/, "").toLowerCase()}`)
          .maybeSingle();

        // Get creator data if exists
        let creator = null;
        if (media.creator_id) {
          const { data: creatorData } = await supabase
            .from("profiles")
            .select("first_name, last_name, email")
            .eq("id", media.creator_id)
            .single();
          creator = creatorData;
        }

        return {
          ...media,
          podcast,
          nominee,
          creator,
        };
      })
    );

    return res.status(200).json(successResponse(enrichedMedia));
  } catch (error) {
    console.error("Admin pending media error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
