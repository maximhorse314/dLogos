import {
  createBackendSupabaseClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  videoId: z.string().uuid("Invalid video ID"),
});

const DeleteBodySchema = z.object({
  signature_id: z.string().uuid().optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for DELETE - don't require auth since anonymous signers need access
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["DELETE", "OPTIONS"],
    requireAuth: false,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, videoId } = queryResult.data;

  if (method === "DELETE") {
    try {
      // Try to get authenticated user (optional)
      const user = await getBackendSupabaseUser(req).catch(() => null);

      // Parse optional signature_id from body for anonymous ownership verification
      const bodyResult = DeleteBodySchema.safeParse(req.body || {});
      const signatureIdFromBody = bodyResult.success ? bodyResult.data.signature_id : undefined;

      // Fetch video with signature to verify ownership and campaign
      const { data: video, error: videoError } = await supabase
        .from("campaign_videos")
        .select(
          `
          id,
          signer_id,
          signature_id,
          campaign_id,
          campaigns!campaign_id (
            slug
          ),
          campaign_signatures!signature_id (
            signer_id,
            email
          )
        `
        )
        .eq("id", videoId)
        .single();

      if (videoError || !video) {
        return res.status(404).json(errorResponse("Video not found"));
      }

      // Verify video belongs to this campaign
      const campaign = video.campaigns as unknown as { slug: string } | null;
      if (!campaign || campaign.slug !== slug) {
        return res
          .status(404)
          .json(errorResponse("Video not found for this campaign"));
      }

      // Check ownership
      const linkedSignature = video.campaign_signatures as unknown as {
        signer_id: string | null;
        email: string | null;
      } | null;

      let isOwner = false;
      let isAdmin = false;

      if (user?.id) {
        // Authenticated user - check via user id/email
        isOwner =
          video.signer_id === user.id ||
          linkedSignature?.signer_id === user.id ||
          linkedSignature?.email === user.email;
        isAdmin = isDLogosEmail(user.email || "");
      } else if (signatureIdFromBody && video.signature_id) {
        // Anonymous user - verify they own the signature linked to this video
        isOwner = video.signature_id === signatureIdFromBody;
      }

      if (!isOwner && !isAdmin) {
        return res
          .status(403)
          .json(errorResponse("You can only delete your own video"));
      }

      // Delete video record
      const { error: deleteError } = await supabase
        .from("campaign_videos")
        .delete()
        .eq("id", videoId);

      if (deleteError) {
        console.error("Error deleting video:", deleteError);
        return res
          .status(500)
          .json(errorResponse("delete_video_failed", "Error deleting video. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          deleted: true,
          message: "Video deleted successfully",
        })
      );
    } catch (error) {
      console.error("Video delete error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
