import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import type { CampaignPodcastNomination } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  signature_id: z.string().uuid("Invalid signature ID").optional(),
  anonymous_id: z.string().uuid("Invalid anonymous ID").optional(),
});

const CreateNominationSchema = z
  .object({
    podcast_id: z.string().uuid("Invalid podcast ID"),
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

  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid campaign slug: ${queryResult.error.message}`));
  }

  const { slug, signature_id: querySignatureId, anonymous_id: queryAnonymousId } = queryResult.data;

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

  const campaignId = campaign.id;

  if (method === "GET") {
    try {
      // Get nominations with vote counts using RPC function
      const { data: nominations, error: nominationsError } = await supabase.rpc(
        "get_campaign_podcast_nominations",
        {
          p_campaign_id: campaignId,
          p_signature_id: querySignatureId || null,
          p_anonymous_id: queryAnonymousId || null
        }
      );

      if (nominationsError) {
        console.error("Error fetching podcast nominations:", nominationsError);
        return res
          .status(500)
          .json(
            errorResponse(
              "fetch_nominations_failed", "Error fetching nominations. Please try again."
            )
          );
      }

      // Transform to match interface
      const transformedNominations: CampaignPodcastNomination[] = (
        nominations || []
      ).map((nom: any) => ({
        id: nom.id,
        campaign_id: nom.campaign_id,
        podcast_id: nom.podcast_id,
        podcast_name: nom.podcast_name,
        podcast_image_url: nom.podcast_image_url,
        podcast_slug: nom.podcast_slug,
        vote_count: nom.vote_count || 0,
        nominated_at: nom.created_at,
        has_voted: nom.has_voted || false,
        nominator_name: nom.nominator_name,
        voters: nom.voters || [],
      }));

      return res.status(200).json(
        successResponse({
          nominations: transformedNominations,
        })
      );
    } catch (error) {
      console.error("Podcasts GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (method === "POST") {
    try {
      const bodyResult = CreateNominationSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { podcast_id, signature_id, anonymous_id } = bodyResult.data;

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

        if (signature.campaign_id !== campaignId) {
          return res
            .status(400)
            .json(errorResponse("Signature does not belong to this campaign"));
        }
      }

      // Get podcast details from podcasts table
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id, name, image_url, slug")
        .eq("id", podcast_id)
        .single();

      if (podcastError || !podcast) {
        return res.status(400).json(errorResponse("Podcast not found"));
      }

      // Check if already nominated
      const { data: existingNomination } = await supabase
        .from("campaign_podcast_nominations")
        .select("id")
        .eq("campaign_id", campaignId)
        .eq("podcast_id", podcast_id)
        .single();

      if (existingNomination) {
        // Already nominated - automatically add a vote
        const voteData: Record<string, string> = {
          nomination_id: existingNomination.id,
        };

        if (signature_id) {
          voteData.signature_id = signature_id;
        } else if (anonymous_id) {
          voteData.anonymous_id = anonymous_id;
        }

        const { error: voteError } = await supabase
          .from("campaign_podcast_votes")
          .insert(voteData);

        // Ignore duplicate vote errors
        if (voteError && voteError.code !== "23505") {
          console.error("Error adding vote:", voteError);
        }

        return res.status(200).json(
          successResponse({
            id: existingNomination.id,
            campaign_id: campaignId,
            podcast_id,
            podcast_name: podcast.name,
            already_nominated: true,
          })
        );
      }

      // Create new nomination (podcast data comes from JOIN in RPC function)
      const nominationData: Record<string, string> = {
        campaign_id: campaignId,
        podcast_id,
      };

      if (signature_id) {
        nominationData.nominated_by = signature_id;
      } else if (anonymous_id) {
        nominationData.anonymous_id = anonymous_id;
      }

      const { data: nomination, error: createError } = await supabase
        .from("campaign_podcast_nominations")
        .insert(nominationData)
        .select("id")
        .single();

      if (createError) {
        console.error("Error creating nomination:", createError);

        // Handle unique constraint violation (race condition)
        if (createError.code === "23505") {
          return res
            .status(409)
            .json(errorResponse("This podcast has already been nominated"));
        }

        return res
          .status(500)
          .json(errorResponse("create_nomination_failed", "Error creating nomination. Please try again."));
      }

      // Add vote from the nominator
      const voteData: Record<string, string> = {
        nomination_id: nomination.id,
      };

      if (signature_id) {
        voteData.signature_id = signature_id;
      } else if (anonymous_id) {
        voteData.anonymous_id = anonymous_id;
      }

      await supabase.from("campaign_podcast_votes").insert(voteData);

      return res.status(201).json(
        successResponse({
          id: nomination.id,
          campaign_id: campaignId,
          podcast_id,
          podcast_name: podcast.name,
        })
      );
    } catch (error) {
      console.error("Podcasts POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
