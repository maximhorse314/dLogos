import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { PodcastNominationVotesCountSchema } from "@/schemas/podcast";

/**
 * Count endpoint for podcast nomination votes
 * 
 * GET /api/v2/podcast-nomination-votes/count
 * 
 * Returns the total count of nominations based on grouping parameters
 * 
 * Query Parameters:
 * 
 * Filters:
 * - podcast_id: Filter by podcast UUID
 * - x_handle: Filter by nominee's X handle
 * - voter_id: Filter by voter's profile UUID
 * - days: Filter by created_at within last N days (1-365, omit for all time)
 * 
 * Distinct Counting (controls what to count distinctly):
 * - distinct_podcast: Count distinct podcasts (default: true)
 * - distinct_x_handle: Count distinct X handles (default: true)
 * - distinct_voter: Count distinct voters (default: true)
 * 
 * Response Format:
 * { count: number }
 * 
 * Examples:
 * - /api/v2/podcast-nomination-votes/count - Total count of all nomination combinations
 * - /api/v2/podcast-nomination-votes/count?voter_id=123 - Total nominations by a specific user
 * - /api/v2/podcast-nomination-votes/count?podcast_id=456 - Total nominations for a podcast
 * - /api/v2/podcast-nomination-votes/count?podcast_id=456&distinct_voter=false - Unique nominees for a podcast
 * - /api/v2/podcast-nomination-votes/count?x_handle=@elonmusk&distinct_podcast=false - Podcasts nominated for @elonmusk
 * - /api/v2/podcast-nomination-votes/count?days=7 - Nominations from the last 7 days
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ count: number } | any>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  
  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate query parameters
    const queryValidation = PodcastNominationVotesCountSchema.safeParse(req.query);

    if (!queryValidation.success) {
      return res.status(400).json(
        errorResponse(`Invalid query parameters: ${queryValidation.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`)
      );
    }

    const {
      podcast_id,
      x_handle,
      voter_id,
      distinct_podcast,
      distinct_x_handle,
      distinct_voter,
      days
    } = queryValidation.data;

    // Get total count using the distinct parameters
    const { data: totalCountData, error: countError } = await supabase
      .rpc("get_podcast_nomination_votes_count", {
        p_podcast_id: podcast_id || null,
        p_x_handle: x_handle || null,
        p_voter_id: voter_id || null,
        p_distinct_podcast: distinct_podcast,
        p_distinct_x_handle: distinct_x_handle,
        p_distinct_voter: distinct_voter,
        p_days: days || null
      });

    if (countError) {
      console.error("Error fetching count:", countError);
      return res.status(500).json(
        errorResponse("fetch_count_failed", "Couldn't fetch count. Please try again.")
      );
    }

    return res.status(200).json(
      successResponse({
        count: totalCountData || 0
      })
    );

  } catch (error) {
    console.error("Error fetching podcast nomination votes count:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

