import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

/**
 * Admin endpoint for managing campaign milestone tweet configuration
 * GET: Fetch current config
 * PUT: Update config (enabled, test_mode)
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "PUT", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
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
      console.error("[admin/campaign-milestone-tweets/config] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("campaign_milestone_tweet_config")
        .select("*")
        .single();

      if (error) {
        // If no config exists, return defaults
        if (error.code === "PGRST116") {
          return res.status(200).json(successResponse({
            enabled: false,
            test_mode: true,
          }));
        }
        console.error("[admin/campaign-milestone-tweets/config] config fetch failed", error);
        return res.status(500).json(errorResponse("config_fetch_failed", "Couldn't load the milestone tweet settings. Please try again."));
      }

      return res.status(200).json(successResponse(data));
    }

    if (req.method === "PUT") {
      const { enabled, test_mode } = req.body;

      // Check if config exists
      const { data: existing } = await supabase
        .from("campaign_milestone_tweet_config")
        .select("*")
        .single();

      let result;
      if (existing) {
        // Update existing - only update fields that are provided
        const updateData: Record<string, boolean> = {};
        if (enabled !== undefined) updateData.enabled = enabled;
        if (test_mode !== undefined) updateData.test_mode = test_mode;

        result = await supabase
          .from("campaign_milestone_tweet_config")
          .update(updateData)
          .eq("id", existing.id)
          .select()
          .single();
      } else {
        // Insert new
        result = await supabase
          .from("campaign_milestone_tweet_config")
          .insert({
            enabled: enabled ?? false,
            test_mode: test_mode ?? true,
          })
          .select()
          .single();
      }

      if (result.error) {
        console.error("[admin/campaign-milestone-tweets/config] config save failed", result.error);
        return res.status(500).json(errorResponse("config_save_failed", "Couldn't save the milestone tweet settings. Please try again."));
      }

      return res.status(200).json(successResponse(result.data));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in campaign milestone tweet config:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
