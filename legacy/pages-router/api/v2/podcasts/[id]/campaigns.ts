// DEPRECATED (architecture v2, 2026-10-12): no caller left (its only hook is imported by nothing). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { z } from "zod";
import type { PodcastCampaign, CampaignTopicVoter } from "@/interfaces/campaign";

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  signature_id: z.string().uuid().optional(),
  anonymous_id: z.string().uuid().optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ campaigns: PodcastCampaign[] }>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  const supabase = createBackendSupabaseClient(req);

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  try {
    const validationResult = QuerySchema.safeParse(req.query);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors
        .map((err) => err.message)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const { id: podcastId, signature_id, anonymous_id } = validationResult.data;

    // Query campaign_podcast_nominations joined with campaigns
    const { data: podcastCampaigns, error: queryError } = await supabase
      .from("campaign_podcast_nominations")
      .select(`
        id,
        campaign_id,
        campaigns!inner (
          slug,
          title,
          hook,
          hero_image_url,
          status,
          deleted_at
        )
      `)
      .eq("podcast_id", podcastId)
      .is("campaigns.deleted_at", null)
      .eq("campaigns.status", "active");

    if (queryError) {
      console.error("Error fetching podcast campaigns:", queryError);
      return res.status(500).json(
        errorResponse("fetch_campaigns_failed", "Couldn't fetch campaigns. Please try again.")
      );
    }

    // Get vote counts and voter details for each campaign podcast nomination
    const nominationIds = (podcastCampaigns || []).map((pc: any) => pc.id);

    let voteCounts: Record<string, number> = {};
    let votersMap: Record<string, CampaignTopicVoter[]> = {};
    let userVotes: Set<string> = new Set();

    if (nominationIds.length > 0) {
      // Fetch votes with signature details for voter info
      const { data: votes, error: votesError } = await supabase
        .from("campaign_podcast_votes")
        .select(`
          id,
          nomination_id,
          signature_id,
          anonymous_id,
          created_at,
          campaign_signatures (
            id,
            display_name,
            first_name
          )
        `)
        .in("nomination_id", nominationIds)
        .order("created_at", { ascending: false });

      if (!votesError && votes) {
        // Process votes
        for (const vote of votes as any[]) {
          const nominationId = vote.nomination_id;

          // Count votes
          voteCounts[nominationId] = (voteCounts[nominationId] || 0) + 1;

          // Check if current user voted
          if (signature_id && vote.signature_id === signature_id) {
            userVotes.add(nominationId);
          }
          if (anonymous_id && vote.anonymous_id === anonymous_id) {
            userVotes.add(nominationId);
          }

          // Collect voter info (limit to 5 per campaign)
          if (!votersMap[nominationId]) {
            votersMap[nominationId] = [];
          }
          if (votersMap[nominationId].length < 5) {
            const signature = vote.campaign_signatures;
            const voterName = signature?.display_name || signature?.first_name || "Anonymous";
            votersMap[nominationId].push({
              id: vote.id,
              name: voterName,
              image_url: undefined,
              voted_at: vote.created_at,
            });
          }
        }
      }
    }

    // Transform to response format
    const campaigns: PodcastCampaign[] = (podcastCampaigns || []).map((pc: any) => ({
      id: pc.id,
      campaign_id: pc.campaign_id,
      campaign_slug: pc.campaigns.slug,
      campaign_title: pc.campaigns.title,
      campaign_hook: pc.campaigns.hook,
      campaign_image_url: pc.campaigns.hero_image_url,
      vote_count: voteCounts[pc.id] || 0,
      has_voted: userVotes.has(pc.id),
      voters: votersMap[pc.id] || [],
    }));

    // Sort by vote count descending
    campaigns.sort((a, b) => b.vote_count - a.vote_count);

    return res.status(200).json(successResponse({ campaigns }));
  } catch (error) {
    console.error("Error in podcast campaigns API:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
