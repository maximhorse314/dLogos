import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import type { CampaignActivity } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  limit: z.coerce.number().min(1).max(100).default(30),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, limit } = queryResult.data;

  // Get campaign ID from slug
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (campaignError || !campaign) {
    return res.status(404).json(errorResponse("Campaign not found"));
  }

  // Fetch activity using RPC
  const { data: activities, error: activityError } = await supabase.rpc(
    "get_campaign_recent_activity",
    {
      p_campaign_id: campaign.id,
      p_limit: limit,
    }
  );

  if (activityError) {
    console.error("Error fetching campaign activity:", activityError);
    return res
      .status(500)
      .json(errorResponse("fetch_activity_failed", "Error fetching activity. Please try again."));
  }

  // Count votes from last 24 hours by filtering the activities
  const voteActivities = (activities || []).filter(
    (a: CampaignActivity) =>
      a.activity_type === "speaker_vote" || a.activity_type === "podcast_vote"
  );

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const totalRecentVotes = voteActivities.filter(
    (a: CampaignActivity) => new Date(a.created_at) >= twentyFourHoursAgo
  ).length;

  return res.status(200).json(
    successResponse({
      activities: (activities || []) as CampaignActivity[],
      total_recent_votes: totalRecentVotes,
    })
  );
}
