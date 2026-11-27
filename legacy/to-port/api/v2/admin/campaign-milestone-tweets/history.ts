import { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

/**
 * Admin endpoint for fetching campaign milestone tweet history
 * GET: Fetch history with pagination and filtering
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
      console.error("[admin/campaign-milestone-tweets/history] requester profile lookup failed", requesterProfileError);
      return res.status(500).json(
        errorResponse("requester_profile_lookup_failed", "Couldn't verify your account. Please try again.")
      );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    if (req.method === "GET") {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 10;
      const status = req.query.status as string;
      const campaignId = req.query.campaign_id as string;
      const offset = (page - 1) * limit;

      // Build query
      let query = supabase
        .from("campaign_milestone_tweet_history")
        .select("*", { count: "exact" });

      if (status && status !== "all") {
        query = query.eq("status", status);
      }

      if (campaignId) {
        query = query.eq("campaign_id", campaignId);
      }

      const { data: history, error, count } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        console.error("[admin/campaign-milestone-tweets/history] history fetch failed", error);
        return res.status(500).json(errorResponse("history_fetch_failed", "Couldn't load the tweet history. Please try again."));
      }

      // Fetch campaign data for each history item
      const campaignIds = Array.from(new Set(history?.map((h) => h.campaign_id) || []));
      const { data: campaigns } = await supabase
        .from("campaigns")
        .select("id, title, slug, hero_image_url")
        .in("id", campaignIds);

      const campaignMap = new Map(campaigns?.map((c) => [c.id, c]) || []);

      const enrichedHistory = history?.map((item) => ({
        ...item,
        campaign: campaignMap.get(item.campaign_id),
      }));

      return res.status(200).json(
        successResponse({
          history: enrichedHistory,
          pagination: {
            total: count || 0,
            page,
            limit,
            totalPages: Math.ceil((count || 0) / limit),
          },
        })
      );
    }

    return res.status(405).json(errorResponse("Method not allowed"));
  } catch (error) {
    console.error("Error in campaign milestone tweet history:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
