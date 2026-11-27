import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";

interface EngagementResult {
  engagements: Record<string, boolean>;
}

/**
 * GET /api/v2/topics/engagement
 *
 * Batch endpoint to check topic engagement for multiple nominations.
 * Returns whether the user has engaged with topics (created or upvoted) for each nomination.
 *
 * Query params:
 * - nominations: comma-separated "podcastId:speakerXHandle" pairs
 *
 * Returns:
 * - engagements: { "podcastId:handle": true/false, ... }
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<EngagementResult>>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  // Public read access (returns empty for unauthenticated users)
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  try {
    const { nominations } = req.query;

    // Validate nominations parameter
    if (!nominations || typeof nominations !== "string") {
      return res.status(400).json(errorResponse("nominations query parameter is required"));
    }

    // Parse nominations (format: "podcastId:xHandle,podcastId:xHandle,...")
    const nominationPairs = nominations.split(",").map(pair => {
      const [podcastId, xHandle] = pair.split(":");
      return { podcastId, xHandle };
    });

    // Validate format
    const invalidPairs = nominationPairs.filter(p => !p.podcastId || !p.xHandle);
    if (invalidPairs.length > 0) {
      return res.status(400).json(
        errorResponse("Invalid nominations format. Expected: podcastId:xHandle,podcastId:xHandle,...")
      );
    }

    // Limit to prevent abuse
    if (nominationPairs.length > 50) {
      return res.status(400).json(errorResponse("Maximum 50 nominations per request"));
    }

    const supabase = createBackendSupabaseClient(req);

    // Try to get user ID - return empty if not authenticated
    let userId: string | null = null;
    try {
      userId = await getAllAuthUserProfileId(req, supabase);
    } catch {
      // User not authenticated - return empty engagements
      return res.status(200).json(successResponse({ engagements: {} }));
    }

    if (!userId) {
      return res.status(200).json(successResponse({ engagements: {} }));
    }

    // Initialize all engagements as false
    const engagements: Record<string, boolean> = {};
    nominationPairs.forEach(({ podcastId, xHandle }) => {
      engagements[`${podcastId}:${xHandle}`] = false;
    });

    // Check each nomination for engagement
    // User is "engaged" if they have:
    // 1. Created any topic for that nomination (creator_id = userId)
    // 2. Upvoted any topic for that nomination (topic_votes.voter_id = userId)

    for (const { podcastId, xHandle } of nominationPairs) {
      const key = `${podcastId}:${xHandle}`;

      // Normalize the xHandle to match how topics store speaker_x_handle
      const normalizedHandle = formatTwitterHandle(xHandle);

      if (!normalizedHandle) {
        continue;
      }

      // Check if user created any topics for this nomination
      const { count: createdCount, error: createdError } = await supabase
        .from("topics")
        .select("id", { count: "exact", head: true })
        .eq("podcast_id", podcastId)
        .ilike("speaker_x_handle", normalizedHandle)
        .eq("creator_id", userId);

      if (createdError) {
        console.error(`Error checking created topics for ${key}:`, createdError);
      }

      if (createdCount && createdCount > 0) {
        engagements[key] = true;
        continue; // Already engaged, no need to check votes
      }

      // Get all topic IDs for this nomination
      const { data: topics, error: topicsError } = await supabase
        .from("topics")
        .select("id")
        .eq("podcast_id", podcastId)
        .ilike("speaker_x_handle", normalizedHandle);

      if (topicsError) {
        console.error(`Error fetching topics for ${key}:`, topicsError);
        continue;
      }

      if (topics && topics.length > 0) {
        const topicIds = topics.map(t => t.id);

        // Check if user has voted on any of these topics
        const { count: voteCount, error: voteError } = await supabase
          .from("topic_votes")
          .select("id", { count: "exact", head: true })
          .in("topic_id", topicIds)
          .eq("voter_id", userId);

        if (voteError) {
          console.error(`Error checking votes for ${key}:`, voteError);
          continue;
        }

        if (voteCount && voteCount > 0) {
          engagements[key] = true;
        }
      }
    }

    return res.status(200).json(successResponse({ engagements }));
  } catch (error) {
    console.error("Error in topic engagement endpoint:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
