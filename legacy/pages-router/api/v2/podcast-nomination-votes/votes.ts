// DEPRECATED (architecture v2, 2026-10-12): reads the retired podcast_nomination_votes path; no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { PodcastNominationVote } from "@/interfaces/podcast";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { PodcastVotesQuerySchema } from "@/schemas/podcast";

/**
 * Collection endpoint for querying individual podcast votes with pagination
 * 
 * GET /api/v2/podcast-nomination-votes/votes
 * 
 * Returns: PodcastNominationVote[] (individual votes, not aggregated)
 * 
 * Query Parameters:
 * 
 * Filters:
 * - podcast_id: Filter by podcast UUID
 * - x_handle: Filter by nominee's X handle
 * - voter_id: Filter by voter's profile UUID
 * 
 * Pagination:
 * - page: Page number (default: 1)
 * - limit: Items per page (default: 10, max: 100)
 * 
 * Sorting:
 * - Results are sorted by created_at in descending order (newest first)
 * - This sorting is fixed and cannot be changed via query parameters
 * 
 * Include Flags:
 * - include_podcast: Include podcast details (default: true)
 * - include_nominee: Include nominee details (default: true)
 * - include_voter: Include voter details (default: true)
 * 
 * Response Format:
 * { votes: PodcastNominationVote[] }
 * 
 * Examples:
 * - /api/v2/podcast-nomination-votes/votes - All votes with default pagination sorted by created_at descending
 * - /api/v2/podcast-nomination-votes/votes?voter_id=123 - All votes by a specific user
 * - /api/v2/podcast-nomination-votes/votes?podcast_id=456 - All votes for a podcast
 * - /api/v2/podcast-nomination-votes/votes?x_handle=@elonmusk - All votes for @elonmusk
 * - /api/v2/podcast-nomination-votes/votes?podcast_id=456&x_handle=@sama&page=2 - Specific nomination votes with pagination
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastNominationVote[] | any>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  
  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate query parameters
    const queryValidation = PodcastVotesQuerySchema.safeParse(req.query);

    if (!queryValidation.success) {
      return res.status(400).json(
        errorResponse(`Invalid query parameters: ${queryValidation.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`)
      );
    }

    const {
      podcast_id,
      x_handle,
      voter_id,
      page,
      limit,
      include_podcast,
      include_nominee,
      include_voter
    } = queryValidation.data;

    // Fetch votes using get_podcast_votes
    const { data: votes, error: votesError } = await supabase
      .rpc("get_podcast_votes", {
        p_podcast_id: podcast_id || null,
        p_x_handle: x_handle || null,
        p_voter_id: voter_id || null,
        p_current_page: page,
        p_items_per_page: limit,
        p_include_podcast: include_podcast,
        p_include_nominee: include_nominee,
        p_include_voter: include_voter
      });

    if (votesError) {
      console.error("Error fetching votes:", votesError);
      return res.status(500).json(
        errorResponse("fetch_votes_failed", "Couldn't fetch votes. Please try again.")
      );
    }

    return res.status(200).json(
      successResponse({
        votes: votes as PodcastNominationVote[] || []
      })
    );

  } catch (error) {
    console.error("Error fetching podcast votes:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

