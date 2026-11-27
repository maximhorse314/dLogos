import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const NominateSpeakerSchema = z
  .object({
    x_handle: z.string().min(1, "X handle is required").max(50),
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

  // Only allow POST for nominations
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  if (method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);
  const serviceRoleClient = createBackendServiceRoleClient();

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug } = queryResult.data;

  // Validate body
  const bodyResult = NominateSpeakerSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
  }

  const { x_handle, signature_id, anonymous_id } = bodyResult.data;

  // Normalize x_handle (ensure it starts with @)
  const normalizedHandle = x_handle.startsWith("@") ? x_handle : `@${x_handle}`;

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

    // Check if speaker with this x_handle already exists for this campaign
    const { data: existingSpeaker } = await supabase
      .from("campaign_speakers")
      .select("id")
      .eq("campaign_id", campaign.id)
      .eq("x_handle", normalizedHandle)
      .single();

    if (existingSpeaker) {
      return res
        .status(409)
        .json(errorResponse("This speaker has already been nominated"));
    }

    // Look up the profile to get metadata (reserved or claimed KOL)
    const { data: nomineeProfile } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, bio, image_url, x_handle")
      .eq("x_handle", normalizedHandle)
      .or("profile_type.eq.reserved,node_type.eq.kol")
      .maybeSingle();

    // Create speaker - use profile data if available
    const speakerData: Record<string, unknown> = {
      campaign_id: campaign.id,
      x_handle: normalizedHandle,
      display_name: nomineeProfile
        ? `${nomineeProfile.first_name || ""} ${nomineeProfile.last_name || ""}`.trim() || normalizedHandle
        : normalizedHandle,
      bio: nomineeProfile?.bio || null,
      image_url: nomineeProfile?.image_url || null,
      is_featured: false, // User nominations are not featured by default
    };

    // Use service role client to bypass RLS (RLS only allows admin inserts)
    const { data: speaker, error: createError } = await serviceRoleClient
      .from("campaign_speakers")
      .insert(speakerData)
      .select("id, display_name, x_handle, image_url, bio")
      .single();

    if (createError) {
      console.error("Error creating speaker:", createError);

      // Handle unique constraint violation
      if (createError.code === "23505") {
        return res
          .status(409)
          .json(errorResponse("This speaker has already been nominated"));
      }

      return res
        .status(500)
        .json(errorResponse("nominate_speaker_failed", "Error nominating speaker. Please try again."));
    }

    // Add vote from the nominator (like podcasts do)
    const voteData: Record<string, string> = {
      campaign_speaker_id: speaker.id,
    };
    if (signature_id) {
      voteData.signature_id = signature_id;
    } else if (anonymous_id) {
      voteData.anonymous_id = anonymous_id;
    }
    await serviceRoleClient.from("campaign_speaker_votes").insert(voteData);

    return res.status(201).json(
      successResponse({
        id: speaker.id,
        campaign_id: campaign.id,
        display_name: speaker.display_name,
        x_handle: speaker.x_handle,
        image_url: speaker.image_url,
        bio: speaker.bio,
        vote_count: 1,
      })
    );
  } catch (error) {
    console.error("Speaker nomination error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
