import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import type { CampaignSpeaker } from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  signature_id: z.string().uuid("Invalid signature ID").optional(),
  anonymous_id: z.string().uuid("Invalid anonymous ID").optional(),
});

const CreateSpeakerSchema = z.object({
  profile_id: z.string().uuid("Invalid profile ID").optional(),
  x_handle: z.string().max(50).optional(),
  display_name: z.string().min(1, "Display name is required").max(200),
  title: z.string().max(200).optional(),
  bio: z.string().max(1000).optional(),
  image_url: z.string().url().optional(),
  is_featured: z.boolean().default(false),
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

  const { slug, signature_id, anonymous_id } = queryResult.data;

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
      // Get speakers with vote counts using RPC function
      const { data: speakers, error: speakersError } = await supabase.rpc(
        "get_campaign_speakers",
        {
          p_campaign_id: campaignId,
          p_signature_id: signature_id || null,
          p_anonymous_id: anonymous_id || null
        }
      );

      if (speakersError) {
        console.error("Error fetching speakers:", speakersError);
        return res
          .status(500)
          .json(errorResponse("fetch_speakers_failed", "Error fetching speakers. Please try again."));
      }

      // Transform to match interface
      const transformedSpeakers: CampaignSpeaker[] = (speakers || []).map(
        (speaker: any) => ({
          id: speaker.id,
          campaign_id: speaker.campaign_id,
          profile_id: speaker.profile_id,
          x_handle: speaker.x_handle,
          display_name: speaker.display_name,
          title: speaker.title,
          bio: speaker.bio,
          image_url: speaker.image_url,
          is_featured: speaker.is_featured,
          vote_count: speaker.vote_count || 0,
          created_at: speaker.created_at,
          has_voted: speaker.has_voted || false,
          nominator_name: speaker.nominator_name,
          voters: speaker.voters || [],
        })
      );

      return res.status(200).json(
        successResponse({
          speakers: transformedSpeakers,
        })
      );
    } catch (error) {
      console.error("Speakers GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (method === "POST") {
    try {
      // Check if user is admin
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user || !isDLogosEmail(user.email)) {
        return res
          .status(403)
          .json(errorResponse("Only admins can add speakers"));
      }

      const bodyResult = CreateSpeakerSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const {
        profile_id,
        x_handle,
        display_name,
        title,
        bio,
        image_url,
        is_featured,
      } = bodyResult.data;

      // Require either profile_id or x_handle
      if (!profile_id && !x_handle) {
        return res
          .status(400)
          .json(errorResponse("Either profile_id or x_handle is required"));
      }

      // Create new speaker
      const { data: speaker, error: createError } = await supabase
        .from("campaign_speakers")
        .insert({
          campaign_id: campaignId,
          profile_id,
          x_handle,
          display_name,
          title,
          bio,
          image_url,
          is_featured,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (createError) {
        console.error("Error creating speaker:", createError);

        // Handle unique constraint violation
        if (createError.code === "23505") {
          return res
            .status(409)
            .json(errorResponse("This speaker has already been added"));
        }

        return res
          .status(500)
          .json(errorResponse("create_speaker_failed", "Error creating speaker. Please try again."));
      }

      return res.status(201).json(
        successResponse({
          id: speaker.id,
          campaign_id: campaignId,
          display_name,
        })
      );
    } catch (error) {
      console.error("Speakers POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
