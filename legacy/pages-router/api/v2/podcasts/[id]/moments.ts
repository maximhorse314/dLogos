import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { CreatePodcastMomentSchema, PodcastMomentsQuerySchema } from "@/schemas/podcast";
import { PodcastMoment } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastMoment | { moments: PodcastMoment[]; pagination?: any }>>
) {
  const { method } = req;
  
  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 10, windowMs: 60000 }, // Moderate rate limiting for moments
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  }
  
  const supabase = createBackendSupabaseClient(req);

  // Validate query parameters
  const validationResult = PodcastMomentsQuerySchema.safeParse(req.query);

  if (!validationResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${validationResult.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }

  const { id: podcastId, page, limit, status } = validationResult.data;

  if (method === "GET") {
    try {
      // Verify podcast exists
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(
          errorResponse("Podcast not found")
        );
      }

      const itemsPerPage = limit ?? 20;
      const currentPage = page ?? 1;
      const offset = (currentPage - 1) * itemsPerPage;

      // Build the query for moments
      let query = supabase
        .from("podcast_moments")
        .select(`
          id,
          podcast_id,
          fan_id,
          asset_url,
          status,
          why_submitted,
          created_at,
          updated_at,
          profiles:fan_id (
            id,
            first_name,
            last_name,
            x_handle,
            image_url
          )
        `, { count: "exact" })
        .eq("podcast_id", podcastId)
        .order("created_at", { ascending: false });

      const hasPending = status.includes("pending");
      const otherStatuses = status.filter(s => s !== "pending");

      let queryFilters: string[] = [];

      // Handle pending moments - requires authentication
      if (hasPending) {
        try {
          const userProfileId = await getAllAuthUserProfileId(req, supabase);
          queryFilters.push(`and(status.eq.pending,fan_id.eq.${userProfileId})`);
        } catch (error) {
          // User not authenticated - skip pending moments
        }
      }

      // Handle other statuses
      if (otherStatuses.length > 0) {
        queryFilters.push(`status.in.(${otherStatuses.join(",")})`);
      }

      // Apply combined filters or return empty if no valid filters
      if (queryFilters.length > 0) {
        query = query.or(queryFilters.join(","));
      } else {
        // No valid filters - return empty results
        query = query.eq("id", "00000000-0000-0000-0000-000000000000");
      }

      // Pagination
      query = query.range(offset, offset + itemsPerPage - 1);

      // Query for paginated moments
      const { data: moments, error: momentsError, count } = await query;
      if (momentsError) {
        console.error("[podcasts/[id]/moments] fetch moments failed", momentsError);
        return res.status(500).json(
          errorResponse("fetch_moments_failed", "Couldn't fetch moments. Please try again.")
        );
      }
      const totalCount = count ?? 0;
      const totalPages = Math.ceil(totalCount / itemsPerPage);

      // Query for total approved moments count (not paginated)
      const { count: totalApprovedCount, error: approvedCountError } = await supabase
        .from("podcast_moments")
        .select("id", { count: "exact", head: true })
        .eq("podcast_id", podcastId)
        .eq("status", "approved");
      if (approvedCountError) {
        console.error("[podcasts/[id]/moments] fetch approved moments count failed", approvedCountError);
        return res.status(500).json(
          errorResponse("fetch_approved_moments_count_failed", "Couldn't fetch approved moments count. Please try again.")
        );
      }

      return res.status(200).json(
        successResponse({
          moments: moments as PodcastMoment[],
          pagination: {
            total_count: totalCount,
            total_pages: totalPages,
            current_page: currentPage,
            items_per_page: itemsPerPage
          },
          totalMomentsCount: totalApprovedCount ?? 0
        })
      );
    } catch (error) {
      console.error("Error fetching podcast moments:", error);
      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else if (method === "POST") {
    try {
      const userProfileId = await getAllAuthUserProfileId(req, supabase);

      // Validate request body
      const bodyValidation = CreatePodcastMomentSchema.safeParse(req.body);

      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }

      const { asset_url, why_submitted } = bodyValidation.data;

      // Check if podcast exists
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(
          errorResponse("Podcast not found")
        );
      }

      // Create new podcast moment
      const { data: newMoment, error: createError } = await supabase
        .from("podcast_moments")
        .insert({
          podcast_id: podcast.id,
          fan_id: userProfileId,
          asset_url,
          why_submitted,
          status: "pending" // New moments start as pending
        })
        .select()
        .single();

      if (createError) {
        console.error("[podcasts/[id]/moments] create moment failed", createError);
        return res.status(500).json(
          errorResponse("create_moment_failed", "Couldn't create moment. Please try again.")
        );
      }

      return res.status(201).json(
        successResponse(newMoment as PodcastMoment)
      );
    } catch (error) {
      console.error("Error creating podcast moment:", error);

      if ((error as Error).message?.includes("Auth error")) {
        return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
      }

      return res.status(500).json(
        errorResponse("internal_error", "Something went wrong. Please try again.")
      );
    }
  } else {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }
}
