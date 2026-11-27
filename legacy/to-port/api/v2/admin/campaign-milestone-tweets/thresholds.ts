import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

/**
 * Admin endpoint for managing campaign milestone thresholds
 * GET: Fetch all thresholds
 * POST: Create new threshold
 * PUT: Update threshold (enable/disable)
 * DELETE: Remove threshold
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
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
      console.error("[admin/campaign-milestone-tweets/thresholds] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("campaign_milestone_thresholds")
        .select("*")
        .order("signature_count", { ascending: true });

      if (error) {
        console.error("[admin/campaign-milestone-tweets/thresholds] thresholds fetch failed", error);
        return res.status(500).json(errorResponse("thresholds_fetch_failed", "Couldn't load milestones. Please try again."));
      }

      return res.status(200).json(successResponse(data));
    }

    if (req.method === "POST") {
      const { signature_count } = req.body;

      if (!signature_count || signature_count < 1) {
        return res.status(400).json(errorResponse("Invalid signature count"));
      }

      const { data, error } = await supabase
        .from("campaign_milestone_thresholds")
        .insert({ signature_count })
        .select()
        .single();

      if (error) {
        if (error.code === "23505") {
          return res.status(400).json(errorResponse("Milestone already exists"));
        }
        console.error("[admin/campaign-milestone-tweets/thresholds] threshold create failed", error);
        return res.status(500).json(errorResponse("threshold_create_failed", "Couldn't create the milestone. Please try again."));
      }

      return res.status(201).json(successResponse(data));
    }

    if (req.method === "PUT") {
      const { id, enabled } = req.body;

      if (!id) {
        return res.status(400).json(errorResponse("Threshold ID required"));
      }

      const { data, error } = await supabase
        .from("campaign_milestone_thresholds")
        .update({ enabled })
        .eq("id", id)
        .select()
        .single();

      if (error) {
        console.error("[admin/campaign-milestone-tweets/thresholds] threshold update failed", error);
        return res.status(500).json(errorResponse("threshold_update_failed", "Couldn't update the milestone. Please try again."));
      }

      return res.status(200).json(successResponse(data));
    }

    if (req.method === "DELETE") {
      const { id } = req.body;

      if (!id) {
        return res.status(400).json(errorResponse("Threshold ID required"));
      }

      const { error } = await supabase
        .from("campaign_milestone_thresholds")
        .delete()
        .eq("id", id);

      if (error) {
        console.error("[admin/campaign-milestone-tweets/thresholds] threshold delete failed", error);
        return res.status(500).json(errorResponse("threshold_delete_failed", "Couldn't delete the milestone. Please try again."));
      }

      return res.status(200).json(successResponse({ deleted: true }));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in campaign milestone thresholds:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
