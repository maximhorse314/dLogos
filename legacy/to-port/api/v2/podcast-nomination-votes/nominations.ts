import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { PodcastNomination } from "@/interfaces/podcast";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { PodcastNominationsQuerySchema } from "@/schemas/podcast";

/**
 * Collection endpoint for querying podcast nominations with flexible filters and grouping
 * 
 * GET /api/v2/podcast-nomination-votes
 * 
 * Returns: PodcastNomination[] (aggregated votes grouped by specified dimensions)
 * 
 * Query Parameters:
 * 
 * Filters:
 * - podcast_id: Filter by podcast UUID
 * - x_handle: Filter by nominee's X handle
 * - voter_id: Filter by voter's profile UUID
 * - days: Filter by created_at within last N days (1-365, omit for all time)
 * 
 * Grouping (controls how votes are aggregated):
 * - group_by_podcast: Group by podcast (default: true)
 * - group_by_x_handle: Group by nominee X handle (default: true)
 * - group_by_voter: Group by voter (default: true)
 * 
 * Pagination (Nominations):
 * - page_nominations: Page number for nominations (default: 1)
 * - limit_nominations: Items per page for nominations (default: 10, max: 100)
 * 
 * Pagination (Votes within nominations):
 * - page_votes: Page number for votes (default: 1)
 * - limit_votes: Items per page for votes (default: 10, max: 100)
 * 
 * Include Flags (Nominations):
 * - include_podcast: Include podcast details (default: true)
 * - include_nominee: Include nominee details (default: true)
 * - include_voter: Include voter details in nominations grouped by voter (default: true)
 * - include_votes: Include votes array in nominations (default: true)
 * 
 * Include Flags (Votes within nominations):
 * - include_votes_podcast: Include podcast in each vote (default: true)
 * - include_votes_nominee: Include nominee in each vote (default: true)
 * - include_votes_voter: Include voter in each vote (default: true)
 * 
 * Sorting:
 * - sort_votes_desc: Sort by votes count DESC (default: true), set to false for ASC
 * 
 * Response Format:
 * { nominations: PodcastNomination[] }
 * 
 * Note: For counts, use /api/v2/podcast-nomination-votes/count
 * 
 * Examples:
 * - /api/v2/podcast-nomination-votes - All nominations grouped by podcast + x_handle + voter
 * - /api/v2/podcast-nomination-votes?voter_id=123 - All nominations by a specific user
 * - /api/v2/podcast-nomination-votes?podcast_id=456 - All nominations for a podcast
 * - /api/v2/podcast-nomination-votes?x_handle=@elonmusk&include_votes=true - Nominations for @elonmusk with votes
 * - /api/v2/podcast-nomination-votes?podcast_id=456&group_by_voter=false - Nominations for podcast grouped only by x_handle
 * - /api/v2/podcast-nomination-votes?podcast_id=456&x_handle=@sama&page_votes=2&limit_votes=20 - Specific nomination with vote pagination
 * - /api/v2/podcast-nomination-votes?x_handle=@sama&group_by_voter=true&include_voter=true - Nominations for @sama grouped by voter with voter details
 * - /api/v2/podcast-nomination-votes?days=7 - All nominations from the last 7 days
 * - /api/v2/podcast-nomination-votes?sort_votes_desc=false - All nominations sorted by votes ASC (lowest first)
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PodcastNomination[] | any>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  
  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate query parameters
    const queryValidation = PodcastNominationsQuerySchema.safeParse(req.query);

    if (!queryValidation.success) {
      return res.status(400).json(
        errorResponse(`Invalid query parameters: ${queryValidation.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`)
      );
    }

    const {
      podcast_id,
      x_handle,
      voter_id,
      field,
      group_by_podcast,
      group_by_x_handle,
      group_by_voter,
      page_nominations,
      page_votes,
      limit_nominations,
      limit_votes,
      include_podcast,
      include_nominee,
      include_voter,
      include_votes,
      include_votes_podcast,
      include_votes_nominee,
      include_votes_voter,
      days,
      sort_votes_desc,
      sort_by
    } = queryValidation.data;

    // Fetch nominations using get_podcast_nomination_votes
    const { data: nominations, error: nominationsError } = await supabase
      .rpc("get_podcast_nomination_votes", {
        p_podcast_id: podcast_id || null,
        p_x_handle: x_handle || null,
        p_voter_id: voter_id || null,
        p_field: field || null,
        p_group_by_podcast: group_by_podcast,
        p_group_by_x_handle: group_by_x_handle,
        p_group_by_voter: group_by_voter,
        p_nominations_page: page_nominations,
        p_nominations_per_page: limit_nominations,
        p_votes_page: page_votes,
        p_votes_per_page: limit_votes,
        p_include_podcast: include_podcast,
        p_include_nominee: include_nominee,
        p_include_voter: include_voter,
        p_include_votes: include_votes,
        p_include_votes_podcast: include_votes_podcast,
        p_include_votes_nominee: include_votes_nominee,
        p_include_votes_voter: include_votes_voter,
        p_days: days || null,
        p_sort_votes_desc: sort_votes_desc,
        p_sort_by: sort_by
      });

    if (nominationsError) {
      console.error("Error fetching nominations:", nominationsError);
      return res.status(500).json(
        errorResponse("fetch_nominations_failed", "Couldn't fetch nominations. Please try again.")
      );
    }

    return res.status(200).json(
      successResponse({
        nominations: nominations as PodcastNomination[] || []
      })
    );

  } catch (error) {
    console.error("Error fetching podcast nomination votes:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
