import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { generateGuestPath } from "@/utils/utils";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const CreateNominationVoteSchema = z
  .object({
    podcast_id: z.string().uuid("Invalid podcast ID"),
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

  // Only allow POST for creating nomination votes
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
  const bodyResult = CreateNominationVoteSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
  }

  const { podcast_id, x_handle, signature_id, anonymous_id } = bodyResult.data;

  // Normalize x_handle (ensure it starts with @)
  const normalizedHandle = x_handle.startsWith("@") ? x_handle : `@${x_handle}`;

  try {
    // Get campaign ID from slug to verify campaign exists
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
    let voter_id: string | null = null;
    if (signature_id) {
      const { data: signature, error: signatureError } = await supabase
        .from("campaign_signatures")
        .select("id, campaign_id, signer_id")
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

      // Use signer_id as voter_id if available
      voter_id = signature.signer_id;
    }

    // Get podcast details to build the nomination URL
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, slug, name, image_url")
      .eq("id", podcast_id)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // Guest pages are canonical on the nominee's profile slug; the handle path
    // is the fallback for a nominee with no profile yet (see docs/tech-debt.md).
    const { data: nomineeProfile } = await serviceRoleClient
      .from("profiles")
      .select("slug")
      .eq("x_handle", normalizedHandle.toLowerCase())
      .maybeSingle();
    const nominationUrl =
      generateGuestPath(podcast.slug, { slug: nomineeProfile?.slug, x_handle: normalizedHandle }) ??
      `/podcasts/${podcast.slug}`;

    // Check if nomination already exists for this podcast + x_handle combination
    const checkQuery = serviceRoleClient
      .from("podcast_nomination_votes")
      .select("id, created_at")
      .eq("podcast_id", podcast_id)
      .eq("x_handle", normalizedHandle);

    // Check for existing vote by this user/anonymous
    if (voter_id) {
      checkQuery.eq("voter_id", voter_id);
    } else if (anonymous_id) {
      checkQuery.eq("anonymous_id", anonymous_id);
    }

    const { data: existingVote } = await checkQuery.maybeSingle();

    if (existingVote) {
      // Vote already exists, return the existing nomination details
      return res.status(200).json(
        successResponse({
          id: existingVote.id,
          podcast_id: podcast_id,
          podcast_slug: podcast.slug,
          podcast_name: podcast.name,
          podcast_image_url: podcast.image_url,
          x_handle: normalizedHandle,
          nomination_url: nominationUrl,
          already_existed: true,
        })
      );
    }

    // Create new nomination vote
    const nominationData: Record<string, unknown> = {
      podcast_id: podcast_id,
      x_handle: normalizedHandle,
      source: "app",
    };

    if (voter_id) {
      nominationData.voter_id = voter_id;
    } else if (anonymous_id) {
      nominationData.anonymous_id = anonymous_id;
    }

    const { data: newVote, error: createError } = await serviceRoleClient
      .from("podcast_nomination_votes")
      .insert(nominationData)
      .select("id, created_at")
      .single();

    if (createError) {
      console.error("Error creating nomination vote:", createError);

      // Handle unique constraint violation (shouldn't happen after our check, but just in case)
      if (createError.code === "23505") {
        return res
          .status(409)
          .json(errorResponse("You have already voted for this nomination"));
      }

      return res
        .status(500)
        .json(errorResponse("create_nomination_failed", "Error creating nomination. Please try again."));
    }

    return res.status(201).json(
      successResponse({
        id: newVote.id,
        podcast_id: podcast_id,
        podcast_slug: podcast.slug,
        podcast_name: podcast.name,
        podcast_image_url: podcast.image_url,
        x_handle: normalizedHandle,
        nomination_url: nominationUrl,
        already_existed: false,
      })
    );
  } catch (error) {
    console.error("Nomination vote error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
