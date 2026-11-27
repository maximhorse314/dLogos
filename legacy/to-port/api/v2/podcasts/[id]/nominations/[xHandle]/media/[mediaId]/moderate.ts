import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";

// ============================================================================
// Nomination Media Moderation API
// POST: Approve or reject a media submission (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  mediaId: z.string().uuid("Invalid media ID"),
});

const ModerateSchema = z.object({
  action: z.enum(["approve", "reject"]),
  rejection_reason: z.string().max(500).optional(),
  is_featured: z.boolean().optional(),
});

async function checkIsAdmin(req: NextApiRequest): Promise<{
  isAdmin: boolean;
  userId: string | null;
}> {
  const supabaseUser = await getBackendSupabaseUser(req);
  if (supabaseUser?.email && isDLogosEmail(supabaseUser.email)) {
    return { isAdmin: true, userId: supabaseUser.id };
  }

  return { isAdmin: false, userId: null };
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
    const { isAdmin, userId } = await checkIsAdmin(req);
    if (!isAdmin) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // Validate request body
    const bodyResult = ModerateSchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res
        .status(400)
        .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
    }

    const { action, rejection_reason, is_featured } = bodyResult.data;

    // Get current media item
    const { data: media, error: fetchError } = await supabase
      .from("podcast_nomination_media")
      .select("id, moderation_status, submitted_by")
      .eq("id", mediaId)
      .eq("podcast_id", podcastId)
      .ilike("x_handle", normalizedHandle)
      .single();

    if (fetchError || !media) {
      return res.status(404).json(errorResponse("Media not found"));
    }

    // Build update object
    const updateData: Record<string, unknown> = {
      moderation_status: action === "approve" ? "approved" : "rejected",
      moderated_by: userId,
      moderated_at: new Date().toISOString(),
    };

    if (action === "reject") {
      updateData.rejection_reason = rejection_reason || "Content does not meet guidelines";
    } else {
      updateData.rejection_reason = null;
    }

    if (is_featured !== undefined && action === "approve") {
      updateData.is_featured = is_featured;
    }

    const { data: updated, error: updateError } = await supabase
      .from("podcast_nomination_media")
      .update(updateData)
      .eq("id", mediaId)
      .select()
      .single();

    if (updateError) {
      console.error("Error moderating media:", updateError);
      return res
        .status(500)
        .json(errorResponse("moderate_media_failed", "Couldn't moderate media. Please try again."));
    }

    // TODO: Send email notification to submitter
    // This will be implemented in a Supabase edge function

    return res.status(200).json(
      successResponse({
        id: updated.id,
        moderation_status: updated.moderation_status,
        rejection_reason: updated.rejection_reason,
        is_featured: updated.is_featured,
        message:
          action === "approve"
            ? "Media approved successfully"
            : "Media rejected successfully",
      })
    );
  } catch (error) {
    console.error("Media moderation error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
