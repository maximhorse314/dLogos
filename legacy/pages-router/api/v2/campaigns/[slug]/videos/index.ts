import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const PaginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(50).default(12),
  featured_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Only allow GET for public video list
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

  if (method === "GET") {
    try {
      const paginationResult = PaginationSchema.safeParse(req.query);
      if (!paginationResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(
              `Invalid pagination parameters: ${paginationResult.error.message}`
            )
          );
      }

      const { page, limit, featured_only } = paginationResult.data;
      const offset = (page - 1) * limit;

      // Build query - only return approved videos
      let query = supabase
        .from("campaign_videos")
        .select(
          `
          id,
          campaign_id,
          signature_id,
          mux_playback_id,
          status,
          duration_seconds,
          thumbnail_url,
          is_featured,
          created_at,
          campaign_signatures!signature_id (
            display_name,
            is_public,
            first_name,
            last_name
          )
        `,
          { count: "exact" }
        )
        .eq("campaign_id", campaignId)
        .eq("moderation_status", "approved")
        .eq("status", "ready")
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });

      if (featured_only) {
        query = query.eq("is_featured", true);
      }

      const { data: videos, error: videosError, count } = await query
        .range(offset, offset + limit - 1);

      if (videosError) {
        console.error("Error fetching videos:", videosError);
        return res
          .status(500)
          .json(errorResponse("fetch_videos_failed", "Error fetching videos. Please try again."));
      }

      // Transform videos for public API response
      const transformedVideos = (videos || []).map((video) => {
        // Type assertion for the joined signature data
        const signature = video.campaign_signatures as unknown as {
          display_name: string;
          is_public: boolean;
          first_name: string;
          last_name: string;
        } | null;

        return {
          id: video.id,
          campaign_id: video.campaign_id,
          mux_playback_id: video.mux_playback_id,
          duration_seconds: video.duration_seconds,
          thumbnail_url: video.thumbnail_url,
          is_featured: video.is_featured,
          created_at: video.created_at,
          signature: signature
            ? {
                display_name: signature.is_public
                  ? signature.display_name
                  : "Anonymous",
                is_public: signature.is_public,
              }
            : undefined,
        };
      });

      const totalPages = Math.ceil((count || 0) / limit);

      return res.status(200).json(
        successResponse({
          videos: transformedVideos,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages,
            hasMore: page < totalPages,
          },
        })
      );
    } catch (error) {
      console.error("Videos GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
