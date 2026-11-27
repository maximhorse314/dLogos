// DEPRECATED (architecture v2, 2026-10-12): media is /api/v2/embedded-media; no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";

// ============================================================================
// Nomination Media Feature Toggle API
// POST: Toggle featured status for a media item (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  mediaId: z.string().uuid("Invalid media ID"),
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

  const { id: podcastId, xHandle, mediaId } = queryResult.data;
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  try {
    // Check if user is admin
    const isAdmin = await checkIsAdmin(req);
    if (!isAdmin) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // Get current media item
    const { data: media, error: fetchError } = await supabase
      .from("podcast_nomination_media")
      .select("id, is_featured, moderation_status")
      .eq("id", mediaId)
      .eq("podcast_id", podcastId)
      .ilike("x_handle", normalizedHandle)
      .single();

    if (fetchError || !media) {
      return res.status(404).json(errorResponse("Media not found"));
    }

    // Can only feature approved media
    if (media.moderation_status !== "approved") {
      return res.status(400).json(errorResponse("Can only feature approved media"));
    }

    // Toggle featured status
    const newFeaturedStatus = !media.is_featured;

    const { error: updateError } = await supabase
      .from("podcast_nomination_media")
      .update({ is_featured: newFeaturedStatus })
      .eq("id", mediaId);

    if (updateError) {
      console.error("Error updating media:", updateError);
      return res
        .status(500)
        .json(errorResponse("update_media_failed", "Couldn't update media. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        id: mediaId,
        is_featured: newFeaturedStatus,
      })
    );
  } catch (error) {
    console.error("Media feature toggle error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
