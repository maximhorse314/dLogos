import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  id: z.string().uuid("Invalid appearance ID"),
});

const UpdateAppearanceSchema = z.object({
  episode_name: z.string().max(500).optional().nullable(),
  episode_image_url: z.string().url().optional().nullable(),
  episode_audio_url: z.string().url().optional().nullable(),
  is_full_episode: z.boolean().optional(),
  start_timestamp_seconds: z.number().int().min(0).optional().nullable(),
  end_timestamp_seconds: z.number().int().min(0).optional().nullable(),
  display_order: z.number().int().min(0).optional(),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

const ReorderSchema = z.object({
  appearances: z.array(z.object({
    id: z.string().uuid(),
    display_order: z.number().int().min(0),
  })),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // All operations require auth (admin only - frontend validates)
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "PATCH", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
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

  const { slug, id } = queryResult.data;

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

  // Use service role client for write operations
  const adminSupabase = createBackendServiceRoleClient();

  // PUT: Update appearance (admin only)
  if (method === "PUT") {
    try {
      const bodyResult = UpdateAppearanceSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const {
        episode_name,
        episode_image_url,
        episode_audio_url,
        is_full_episode,
        start_timestamp_seconds,
        end_timestamp_seconds,
        display_order,
        status,
      } = bodyResult.data;

      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (episode_name !== undefined) updateData.episode_name = episode_name;
      if (episode_image_url !== undefined) updateData.episode_image_url = episode_image_url;
      if (episode_audio_url !== undefined) updateData.episode_audio_url = episode_audio_url;
      if (is_full_episode !== undefined) {
        updateData.is_full_episode = is_full_episode;
        if (is_full_episode) {
          // Clear timestamps when switching to full episode
          updateData.start_timestamp_seconds = null;
          updateData.end_timestamp_seconds = null;
        }
      }
      if (start_timestamp_seconds !== undefined) updateData.start_timestamp_seconds = start_timestamp_seconds;
      if (end_timestamp_seconds !== undefined) updateData.end_timestamp_seconds = end_timestamp_seconds;
      if (display_order !== undefined) updateData.display_order = display_order;
      if (status !== undefined) updateData.status = status;

      const { data: appearance, error } = await adminSupabase
        .from("campaign_appearances")
        .update(updateData)
        .eq("id", id)
        .eq("campaign_id", campaignId)
        .select()
        .single();

      if (error) {
        console.error("Error updating appearance:", error);
        return res.status(500).json(errorResponse("Failed to update appearance"));
      }

      if (!appearance) {
        return res.status(404).json(errorResponse("Appearance not found"));
      }

      return res.status(200).json(successResponse({ appearance }));
    } catch (error) {
      console.error("Appearances PUT error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // PATCH: Reorder appearances (admin only)
  if (method === "PATCH") {
    try {
      const bodyResult = ReorderSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const { appearances } = bodyResult.data;

      // Update each appearance's display_order
      for (const item of appearances) {
        const { error } = await adminSupabase
          .from("campaign_appearances")
          .update({ display_order: item.display_order, updated_at: new Date().toISOString() })
          .eq("id", item.id)
          .eq("campaign_id", campaignId);

        if (error) {
          console.error("Error reordering appearance:", error);
          return res.status(500).json(errorResponse("Failed to reorder appearances"));
        }
      }

      return res.status(200).json(successResponse({ reordered: true }));
    } catch (error) {
      console.error("Appearances PATCH error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // DELETE: Delete appearance (admin only)
  if (method === "DELETE") {
    try {
      const { error } = await adminSupabase
        .from("campaign_appearances")
        .delete()
        .eq("id", id)
        .eq("campaign_id", campaignId);

      if (error) {
        console.error("Error deleting appearance:", error);
        return res.status(500).json(errorResponse("Failed to delete appearance"));
      }

      return res.status(200).json(successResponse({ deleted: true }));
    } catch (error) {
      console.error("Appearances DELETE error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
