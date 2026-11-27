import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

/**
 * Admin endpoint for fetching campaigns list (for dropdown selector)
 * GET: Fetch all active campaigns with signature counts
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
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
      console.error("[admin/campaign-milestone-tweets/campaigns] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "GET") {
      // Fetch campaigns with signature counts
      const { data: campaigns, error } = await supabase
        .from("campaigns")
        .select("id, slug, title")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("[admin/campaign-milestone-tweets/campaigns] campaigns fetch failed", error);
        return res.status(500).json(errorResponse("campaigns_fetch_failed", "Couldn't load campaigns. Please try again."));
      }

      // Get signature counts for each campaign
      const campaignsWithCounts = await Promise.all(
        (campaigns || []).map(async (campaign) => {
          const { count } = await supabase
            .from("campaign_signatures")
            .select("*", { count: "exact", head: true })
            .eq("campaign_id", campaign.id);

          return {
            ...campaign,
            signature_count: count || 0,
          };
        })
      );

      return res.status(200).json(successResponse(campaignsWithCounts));
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in campaign milestone tweets - campaigns:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
