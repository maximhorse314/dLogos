import {
  createBackendSupabaseClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  signatureId: z.string().uuid("Invalid signature ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for GET - don't require auth since anonymous signers need access
  // Ownership is verified by having the signatureId (stored in session, not guessable)
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: false,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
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

  const { slug, signatureId } = queryResult.data;

  if (method === "GET") {
    try {
      // Try to get authenticated user (optional - for additional ownership verification)
      const user = await getBackendSupabaseUser(req).catch(() => null);

      // Fetch signature with comment and verify campaign
      const { data: signature, error: sigError } = await supabase
        .from("campaign_signatures")
        .select(
          `
          id,
          comment,
          signer_id,
          email,
          campaign_id,
          campaigns!campaign_id (
            slug
          )
        `
        )
        .eq("id", signatureId)
        .single();

      if (sigError || !signature) {
        return res.status(404).json(errorResponse("Signature not found"));
      }

      // Verify signature belongs to this campaign
      const campaign = signature.campaigns as unknown as { slug: string } | null;
      if (!campaign || campaign.slug !== slug) {
        return res
          .status(404)
          .json(errorResponse("Signature not found for this campaign"));
      }

      // For authenticated users, verify ownership
      // For anonymous users, having the signatureId is proof of ownership
      // (signatureId is a UUID stored in sessionStorage, only available to the signer)
      if (user?.id) {
        const isOwner =
          signature.signer_id === user.id || signature.email === user.email;
        if (!isOwner) {
          return res
            .status(403)
            .json(errorResponse("You can only view your own voice submission"));
        }
      }

      // Fetch associated video (if any)
      const { data: video, error: videoError } = await supabase
        .from("campaign_videos")
        .select(
          `
          id,
          mux_playback_id,
          status,
          moderation_status,
          duration_seconds,
          thumbnail_url,
          created_at
        `
        )
        .eq("signature_id", signatureId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (videoError) {
        console.error("Error fetching video:", videoError);
        // Continue without video data, don't fail the request
      }

      return res.status(200).json(
        successResponse({
          comment: signature.comment || null,
          video: video
            ? {
                id: video.id,
                mux_playback_id: video.mux_playback_id,
                status: video.status,
                moderation_status: video.moderation_status,
                duration_seconds: video.duration_seconds,
                thumbnail_url: video.thumbnail_url,
                created_at: video.created_at,
              }
            : null,
        })
      );
    } catch (error) {
      console.error("Voice GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
