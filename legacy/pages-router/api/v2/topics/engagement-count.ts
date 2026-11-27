// DEPRECATED (architecture v2, 2026-10-12): no caller left (its only hook is imported by nothing). Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { z } from "zod";

const TopicEngagementCountSchema = z.object({
  user_id: z.string().uuid("user_id must be a valid UUID"),
});

/**
 * Topic Engagement Count API
 *
 * Returns the total count of topics created + topic votes (upvotes) by a user.
 *
 * @route GET /api/v2/topics/engagement-count
 * @param user_id - The user's profile UUID (required)
 * @returns { count: number } - Total engagement count (topics created + upvotes)
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ count: number }>>
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate query parameters
    const queryValidation = TopicEngagementCountSchema.safeParse(req.query);
    if (!queryValidation.success) {
      return res.status(400).json(
        errorResponse(
          `Invalid query parameters: ${queryValidation.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`
        )
      );
    }

    const { user_id } = queryValidation.data;

    // Count topics created by user
    const { count: topicsCreatedCount, error: topicsError } = await supabase
      .from("topics")
      .select("*", { count: "exact", head: true })
      .eq("creator_id", user_id);

    if (topicsError) {
      console.error("Error counting topics created:", topicsError);
      return res.status(500).json(errorResponse("count_topics_failed", "Failed to count topics. Please try again."));
    }

    // Count topic votes (upvotes) by user
    const { count: topicVotesCount, error: votesError } = await supabase
      .from("topic_votes")
      .select("*", { count: "exact", head: true })
      .eq("voter_id", user_id);

    if (votesError) {
      console.error("Error counting topic votes:", votesError);
      return res.status(500).json(errorResponse("count_topic_votes_failed", "Failed to count topic votes. Please try again."));
    }

    const totalCount = (topicsCreatedCount || 0) + (topicVotesCount || 0);

    return res.status(200).json(successResponse({ count: totalCount }));
  } catch (error) {
    console.error("Error fetching topic engagement count:", error);
    return res.status(500).json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
