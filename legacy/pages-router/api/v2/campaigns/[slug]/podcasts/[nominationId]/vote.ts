import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  nominationId: z.string().uuid("Invalid nomination ID"),
});

const VoteSchema = z
  .object({
    signature_id: z.string().uuid("Invalid signature ID").optional(),
    anonymous_id: z.string().uuid("Invalid anonymous ID").optional(),
  })
  .refine((data) => data.signature_id || data.anonymous_id, {
    message: "Either signature_id or anonymous_id must be provided",
  });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Allow POST for voting and DELETE for unvoting
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  if (method !== "POST" && method !== "DELETE") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, nominationId } = queryResult.data;

  // Validate body
  const bodyResult = VoteSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
  }

  const { signature_id, anonymous_id } = bodyResult.data;

  try {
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

    // Verify the nomination exists and belongs to this campaign
    const { data: nomination, error: nominationError } = await supabase
      .from("campaign_podcast_nominations")
      .select("id, campaign_id")
      .eq("id", nominationId)
      .single();

    if (nominationError || !nomination) {
      return res.status(404).json(errorResponse("Nomination not found"));
    }

    if (nomination.campaign_id !== campaign.id) {
      return res
        .status(400)
        .json(errorResponse("Nomination does not belong to this campaign"));
    }

    // If signature_id is provided, verify it exists and belongs to this campaign
    if (signature_id) {
      const { data: signature, error: signatureError } = await supabase
        .from("campaign_signatures")
        .select("id, campaign_id")
        .eq("id", signature_id)
        .single();

      if (signatureError || !signature) {
        return res.status(400).json(errorResponse("Invalid signature ID"));
      }

      if (signature.campaign_id !== campaign.id) {
        return res
          .status(400)
          .json(errorResponse("Signature does not belong to this campaign"));
      }
    }

    // Handle DELETE (unvote)
    if (method === "DELETE") {
      // Build delete query
      let deleteQuery = supabase
        .from("campaign_podcast_votes")
        .delete()
        .eq("nomination_id", nominationId);

      if (signature_id) {
        deleteQuery = deleteQuery.eq("signature_id", signature_id);
      } else if (anonymous_id) {
        deleteQuery = deleteQuery.eq("anonymous_id", anonymous_id);
      }

      const { error: deleteError } = await deleteQuery;

      if (deleteError) {
        console.error("Error deleting vote:", deleteError);
        return res
          .status(500)
          .json(errorResponse("remove_vote_failed", "Error removing vote. Please try again."));
      }

      // Get updated vote count
      const { count } = await supabase
        .from("campaign_podcast_votes")
        .select("*", { count: "exact", head: true })
        .eq("nomination_id", nominationId);

      // If no votes remain, delete the nomination
      if (count === 0) {
        await supabase
          .from("campaign_podcast_nominations")
          .delete()
          .eq("id", nominationId);

        return res.status(200).json(
          successResponse({
            nomination_id: nominationId,
            vote_count: 0,
            voted: false,
            deleted: true,
          })
        );
      }

      return res.status(200).json(
        successResponse({
          nomination_id: nominationId,
          vote_count: count || 0,
          voted: false,
        })
      );
    }

    // Handle POST (vote)
    // Build vote data
    const voteData: Record<string, string> = {
      nomination_id: nominationId,
    };

    if (signature_id) {
      voteData.signature_id = signature_id;
    } else if (anonymous_id) {
      voteData.anonymous_id = anonymous_id;
    }

    // Try to insert the vote
    const { error: voteError } = await supabase
      .from("campaign_podcast_votes")
      .insert(voteData);

    if (voteError) {
      // Handle duplicate vote (already voted)
      if (voteError.code === "23505") {
        return res.status(409).json(errorResponse("You have already voted for this podcast"));
      }

      console.error("Error creating vote:", voteError);
      return res
        .status(500)
        .json(errorResponse("create_vote_failed", "Error creating vote. Please try again."));
    }

    // Get updated vote count
    const { count } = await supabase
      .from("campaign_podcast_votes")
      .select("*", { count: "exact", head: true })
      .eq("nomination_id", nominationId);

    return res.status(201).json(
      successResponse({
        nomination_id: nominationId,
        vote_count: count || 0,
        voted: true,
      })
    );
  } catch (error) {
    console.error("Vote error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
