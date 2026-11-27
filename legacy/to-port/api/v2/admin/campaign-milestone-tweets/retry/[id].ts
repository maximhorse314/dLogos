import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

/**
 * Admin endpoint for retrying failed campaign milestone tweets
 * POST: Retry a specific failed tweet
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return res.status(401).json(errorResponse("Authentication failed"));
  }

  try {
    const supabase = createBackendSupabaseClient(req);
    const requesterProfileId = await getAllAuthUserProfileId(req, supabase);

    // Validate admin access
    const { data: requesterProfile, error: requesterProfileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", requesterProfileId)
      .single();

    if (requesterProfileError) {
      console.error("[admin/campaign-milestone-tweets/retry/[id]] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "POST") {
      const { id } = req.query;

      if (!id || typeof id !== "string") {
        return res.status(400).json(errorResponse("Tweet history ID required"));
      }

      // Fetch the failed tweet
      const { data: tweet, error: fetchError } = await supabase
        .from("campaign_milestone_tweet_history")
        .select("*")
        .eq("id", id)
        .single();

      if (fetchError || !tweet) {
        return res.status(404).json(errorResponse("Tweet not found"));
      }

      if (tweet.status !== "failed") {
        return res.status(400).json(errorResponse("Only failed tweets can be retried"));
      }

      // Check if system is in test mode
      const { data: config } = await supabase
        .from("campaign_milestone_tweet_config")
        .select("*")
        .single();

      const isTestMode = config?.test_mode ?? true;

      // For now, just mark as pending for retry
      // In production, this would trigger the actual Twitter API call
      const newStatus = isTestMode ? "test_mode" : "pending";

      const { data: updated, error: updateError } = await supabase
        .from("campaign_milestone_tweet_history")
        .update({
          status: newStatus,
          error_message: null,
          is_test: isTestMode,
        })
        .eq("id", id)
        .select()
        .single();

      if (updateError) {
        console.error("[admin/campaign-milestone-tweets/retry/[id]] tweet retry failed", updateError);
        return res.status(500).json(errorResponse("tweet_retry_failed", "Couldn't retry this tweet. Please try again."));
      }

      // TODO: In production, trigger the actual Twitter API call here
      // For now, if in test mode, just mark as test_mode (success in test)
      if (isTestMode) {
        console.log("[Campaign Milestone Tweet - TEST MODE] Would post:", tweet.tweet_content);
      }

      return res.status(200).json(
        successResponse({
          ...updated,
          message: isTestMode
            ? "Tweet logged in test mode"
            : "Tweet queued for retry",
        })
      );
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error retrying campaign milestone tweet:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
