import Mux from "@mux/mux-node";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  videoId: z.string().uuid("Invalid video ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Only allow GET
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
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

  // Verify video belongs to this campaign
  const { data: video, error: videoError } = await supabase
    .from("campaign_videos")
    .select(
      `
      id,
      status,
      mux_upload_id,
      mux_asset_id,
      mux_playback_id,
      campaign_id,
      campaigns!campaign_id (
        slug
      )
    `
    )
    .eq("id", videoId)
    .single();

  if (videoError || !video) {
    return res.status(404).json(errorResponse("Video not found"));
  }

  // Supabase returns the relation as an object when using .single()
  const campaign = video.campaigns as unknown as { slug: string } | null;
  if (!campaign || campaign.slug !== slug) {
    return res.status(404).json(errorResponse("Video not found for this campaign"));
  }

  if (method === "GET") {
    // If already ready or errored, return cached status
    if (video.status === "ready" || video.status === "error") {
      return res.status(200).json(
        successResponse({
          status: video.status,
          playback_id: video.mux_playback_id,
        })
      );
    }

    // Otherwise, check MUX directly for current status
    if (!process.env.MUX_TOKEN_ID || !process.env.MUX_TOKEN_SECRET) {
      return res.status(200).json(
        successResponse({
          status: video.status,
          playback_id: video.mux_playback_id,
        })
      );
    }

    try {
      const mux = new Mux({
        tokenId: process.env.MUX_TOKEN_ID,
        tokenSecret: process.env.MUX_TOKEN_SECRET,
      });

      // First check the upload status to get the asset ID
      let assetId = video.mux_asset_id;

      if (!assetId && video.mux_upload_id) {
        const upload = await mux.video.uploads.retrieve(video.mux_upload_id);
        assetId = upload.asset_id || null;

        // Update DB with asset ID if we got one
        if (assetId) {
          await supabase
            .from("campaign_videos")
            .update({
              mux_asset_id: assetId,
              status: "processing",
              updated_at: new Date().toISOString(),
            })
            .eq("id", videoId);
        }
      }

      // If we have an asset ID, check asset status
      if (assetId) {
        const asset = await mux.video.assets.retrieve(assetId);

        if (asset.status === "ready") {
          const playbackId = asset.playback_ids?.find(p => p.policy === "public")?.id;
          const duration = asset.duration ? Math.round(asset.duration) : null;

          // Update DB
          await supabase
            .from("campaign_videos")
            .update({
              mux_playback_id: playbackId,
              status: "ready",
              duration_seconds: duration,
              updated_at: new Date().toISOString(),
            })
            .eq("id", videoId);

          return res.status(200).json(
            successResponse({
              status: "ready",
              playback_id: playbackId,
            })
          );
        } else if (asset.status === "errored") {
          await supabase
            .from("campaign_videos")
            .update({
              status: "error",
              updated_at: new Date().toISOString(),
            })
            .eq("id", videoId);

          return res.status(200).json(
            successResponse({
              status: "error",
              playback_id: null,
            })
          );
        }
      }

      // Still processing
      return res.status(200).json(
        successResponse({
          status: "processing",
          playback_id: null,
        })
      );
    } catch (err) {
      console.error("Error checking MUX status:", err);
      // Fall back to DB status on error
      return res.status(200).json(
        successResponse({
          status: video.status,
          playback_id: video.mux_playback_id,
        })
      );
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
