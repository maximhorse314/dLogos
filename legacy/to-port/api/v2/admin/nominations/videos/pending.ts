import { createBackendSupabaseClient } from "@/services/backendAuthService";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";

// ============================================================================
// Admin: Get Pending Videos for Moderation
// GET: Returns all pending video submissions across all nominations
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

    // Fetch pending videos with related data
    const { data: pendingVideos, error: videoError } = await supabase
      .from("nomination_videos")
      .select(`
        id,
        podcast_id,
        x_handle,
        signature_id,
        mux_playback_id,
        mux_asset_id,
        status,
        moderation_status,
        created_at
      `)
      .eq("moderation_status", "pending")
      .in("status", ["ready", "processing"])
      .order("created_at", { ascending: true });

    if (videoError) {
      console.error("Error fetching pending videos:", videoError);
      return res.status(500).json(errorResponse("pending_videos_fetch_failed", "Couldn't load pending videos. Please try again."));
    }

    // Enrich with podcast, nominee, and signature data
    const enrichedVideos = await Promise.all(
      (pendingVideos || []).map(async (video) => {
        // Get podcast data
        const { data: podcast } = await supabase
          .from("podcasts")
          .select("name, slug")
          .eq("id", video.podcast_id)
          .single();

        // Get nominee data (from profiles)
        const { data: nominee } = await supabase
          .from("profiles")
          .select("first_name, last_name")
          .eq("x_handle", `@${video.x_handle.replace(/^@/, "").toLowerCase()}`)
          .maybeSingle();

        // Get signature/submitter data if exists
        let signature = null;
        if (video.signature_id) {
          const { data: signatureData } = await supabase
            .from("nomination_signatures")
            .select("first_name, last_name, email")
            .eq("id", video.signature_id)
            .single();
          signature = signatureData;
        }

        return {
          ...video,
          podcast,
          nominee,
          signature,
        };
      })
    );

    return res.status(200).json(successResponse(enrichedVideos));
  } catch (error) {
    console.error("Admin pending videos error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
