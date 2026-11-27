import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";

// ============================================================================
// Nomination Video Feature Toggle API
// POST: Toggle featured status for a video (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  videoId: z.string().uuid("Invalid video ID"),
});

async function checkIsAdmin(req: NextApiRequest): Promise<boolean> {
  const supabaseUser = await getBackendSupabaseUser(req);
  return Boolean(supabaseUser?.email && isDLogosEmail(supabaseUser.email));
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  if (method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  // Validate query parameters
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle, videoId } = queryResult.data;
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  try {
    // Check if user is admin
    const isAdmin = await checkIsAdmin(req);
    if (!isAdmin) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // Get current video
    const { data: video, error: fetchError } = await supabase
      .from("nomination_videos")
      .select("id, is_featured, moderation_status, status")
      .eq("id", videoId)
      .eq("podcast_id", podcastId)
      .ilike("x_handle", normalizedHandle)
      .single();

    if (fetchError || !video) {
      return res.status(404).json(errorResponse("Video not found"));
    }

    // Can only feature approved and ready videos
    if (video.moderation_status !== "approved" || video.status !== "ready") {
      return res
        .status(400)
        .json(errorResponse("Can only feature approved and ready videos"));
    }

    // Toggle featured status
    const newFeaturedStatus = !video.is_featured;

    const { error: updateError } = await supabase
      .from("nomination_videos")
      .update({
        is_featured: newFeaturedStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", videoId);

    if (updateError) {
      console.error("Error updating video:", updateError);
      return res
        .status(500)
        .json(errorResponse("update_video_failed", "Couldn't update video. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        id: videoId,
        is_featured: newFeaturedStatus,
      })
    );
  } catch (error) {
    console.error("Video feature toggle error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
