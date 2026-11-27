import Mux from "@mux/mux-node";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import type { CreateVideoUploadResponse } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const CreateUploadSchema = z.object({
  signature_id: z.string().uuid().optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for POST
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Limit video uploads
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid campaign slug: ${queryResult.error.message}`));
  }

  const { slug } = queryResult.data;

  // Get campaign ID from slug
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (campaignError || !campaign) {
    return res.status(404).json(errorResponse("Campaign not found"));
  }

  const campaignId = campaign.id;

  if (method === "POST") {
    try {
      const bodyResult = CreateUploadSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { signature_id } = bodyResult.data;

      // Validate signature belongs to this campaign if provided
      if (signature_id) {
        const { data: signature, error: sigError } = await supabase
          .from("campaign_signatures")
          .select("id")
          .eq("id", signature_id)
          .eq("campaign_id", campaignId)
          .single();

        if (sigError || !signature) {
          return res
            .status(400)
            .json(errorResponse("Invalid signature ID for this campaign"));
        }
      }

      // Check MUX credentials
      if (!process.env.MUX_TOKEN_ID || !process.env.MUX_TOKEN_SECRET) {
        console.error("MUX credentials not configured");
        return res
          .status(503)
          .json(errorResponse("Video upload service not configured. Please contact support."));
      }

      // Create MUX upload
      const mux = new Mux({
        tokenId: process.env.MUX_TOKEN_ID,
        tokenSecret: process.env.MUX_TOKEN_SECRET,
      });
      const upload = await mux.video.uploads.create({
        new_asset_settings: {
          playback_policy: ["public"],
          mp4_support: "standard",
          normalize_audio: true,
        },
        cors_origin: "*",
      });

      // Create video record in database (auto-approved for now)
      const { data: video, error: videoError } = await supabase
        .from("campaign_videos")
        .insert({
          campaign_id: campaignId,
          signature_id: signature_id || null,
          mux_upload_id: upload.id,
          status: "pending",
          moderation_status: "approved",
        })
        .select("id")
        .single();

      if (videoError) {
        console.error("Error creating video record:", videoError);
        return res
          .status(500)
          .json(errorResponse("create_video_record_failed", "Error creating video record. Please try again."));
      }

      return res.status(201).json(
        successResponse({
          video_id: video.id,
          mux_upload_id: upload.id,
          mux_upload_url: upload.url,
        } as CreateVideoUploadResponse)
      );
    } catch (error) {
      console.error("Video upload error:", error);
      return res.status(500).json(errorResponse("Error creating video upload"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
