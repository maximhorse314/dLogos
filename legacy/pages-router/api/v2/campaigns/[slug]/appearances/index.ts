import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import type { CampaignAppearance } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  limit: z.coerce.number().min(1).max(100).default(20),
});

const CreateAppearanceSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID"),
  episode_id: z.string().uuid("Invalid episode ID").optional().nullable(),
  episode_name: z.string().max(500).optional().nullable(),
  episode_image_url: z.string().url().optional().nullable(),
  episode_audio_url: z.string().url().optional().nullable(),
  episode_date_published: z.number().int().optional().nullable(),
  episode_duration: z.number().int().min(0).optional().nullable(),
  is_full_episode: z.boolean().default(true),
  start_timestamp_seconds: z.number().int().min(0).optional().nullable(),
  end_timestamp_seconds: z.number().int().min(0).optional().nullable(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, limit } = queryResult.data;

  // GET: Fetch appearances using RPC (public)
  if (method === "GET") {
    try {
      const { data: appearances, error } = await supabase.rpc(
        "get_campaign_appearances",
        {
          p_campaign_slug: slug,
          p_limit: limit,
        }
      );

      if (error) {
        console.error("Error fetching campaign appearances:", error);
        return res
          .status(500)
          .json(errorResponse("fetch_appearances_failed", "Error fetching appearances. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          appearances: (appearances || []) as CampaignAppearance[],
        })
      );
    } catch (error) {
      console.error("Appearances GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // For write operations, get campaign ID from slug first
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

  // POST: Create new appearance (admin only - frontend validates admin)
  if (method === "POST") {
    try {
      const bodyResult = CreateAppearanceSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request: ${bodyResult.error.message}`));
      }

      const {
        podcast_id,
        episode_id,
        episode_name,
        episode_image_url,
        episode_audio_url,
        episode_date_published,
        episode_duration,
        is_full_episode,
        start_timestamp_seconds,
        end_timestamp_seconds,
      } = bodyResult.data;

      // Get current max display_order
      const { data: maxOrderResult } = await adminSupabase
        .from("campaign_appearances")
        .select("display_order")
        .eq("campaign_id", campaignId)
        .order("display_order", { ascending: false })
        .limit(1)
        .single();

      const nextOrder = (maxOrderResult?.display_order ?? -1) + 1;

      const { data: appearance, error } = await adminSupabase
        .from("campaign_appearances")
        .insert({
          campaign_id: campaignId,
          podcast_id,
          episode_id: episode_id || null,
          episode_name: episode_name || null,
          episode_image_url: episode_image_url || null,
          episode_audio_url: episode_audio_url || null,
          episode_date_published: episode_date_published || null,
          episode_duration: episode_duration || null,
          is_full_episode,
          start_timestamp_seconds: is_full_episode ? null : (start_timestamp_seconds || null),
          end_timestamp_seconds: is_full_episode ? null : (end_timestamp_seconds || null),
          display_order: nextOrder,
          status: "approved",
        })
        .select()
        .single();

      if (error) {
        console.error("Error creating appearance:", error);
        if (error.code === "23505") {
          return res
            .status(409)
            .json(errorResponse("This podcast/episode is already added to this campaign"));
        }
        return res.status(500).json(errorResponse("Failed to create appearance"));
      }

      return res.status(201).json(successResponse({ appearance }));
    } catch (error) {
      console.error("Appearances POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
