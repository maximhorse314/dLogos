import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import type {
  CampaignSignature,
  CreateCampaignSignatureResponse,
} from "@/interfaces/campaign";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
});

const PaginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  public_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  with_comment: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  featured_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
});

const CreateSignatureSchema = z.object({
  first_name: z.string().min(1, "First name is required").max(100),
  last_name: z.string().min(1, "Last name is required").max(100),
  email: z.string().email("Invalid email address").max(255),
  display_name: z.string().max(200).optional(),
  is_public: z.boolean().default(true),
  comment: z.string().max(1000).optional(),
  referrer_code: z.string().max(10).optional(),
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
      rateLimit: { maxRequests: 30, windowMs: 60000 }, // Allow frequent signing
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

  const { slug } = queryResult.data;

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
      const paginationResult = PaginationSchema.safeParse(req.query);
      if (!paginationResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(
              `Invalid pagination parameters: ${paginationResult.error.message}`
            )
          );
      }

      const { page, limit, public_only, with_comment, featured_only } = paginationResult.data;
      const offset = (page - 1) * limit;

      // Build query - join profiles to get user image
      let query = supabase
        .from("campaign_signatures")
        .select(
          `
          id,
          campaign_id,
          signer_id,
          first_name,
          last_name,
          display_name,
          comment,
          is_public,
          is_featured,
          created_at,
          signer:profiles!signer_id(id, image_url)
        `,
          { count: "exact" }
        )
        .eq("campaign_id", campaignId)
        .order("created_at", { ascending: false });

      if (public_only) {
        query = query.eq("is_public", true);
      }

      if (with_comment) {
        query = query.not("comment", "is", null);
      }

      if (featured_only) {
        query = query.eq("is_featured", true);
      }

      const { data: signatures, error: signaturesError, count } = await query
        .range(offset, offset + limit - 1);

      if (signaturesError) {
        console.error("Error fetching signatures:", signaturesError);
        return res
          .status(500)
          .json(
            errorResponse("fetch_signatures_failed", "Error fetching signatures. Please try again.")
          );
      }

      // Transform signatures - hide names for non-public, include signer image
      const transformedSignatures: Partial<CampaignSignature>[] = (
        signatures || []
      ).map((sig) => ({
        id: sig.id,
        campaign_id: sig.campaign_id,
        first_name: sig.is_public ? sig.first_name : null,
        last_name: sig.is_public ? sig.last_name : null,
        display_name: sig.is_public ? sig.display_name : "Anonymous",
        comment: sig.comment,
        is_public: sig.is_public,
        is_featured: sig.is_featured ?? false,
        created_at: sig.created_at,
        // Include signer data for public signatures with profile images
        // Note: Supabase returns joined relations as arrays
        signer: sig.is_public && sig.signer && Array.isArray(sig.signer) && sig.signer[0] ? {
          id: sig.signer[0].id,
          image_url: sig.signer[0].image_url,
        } : sig.is_public && sig.signer && !Array.isArray(sig.signer) ? {
          id: (sig.signer as { id: string; image_url?: string }).id,
          image_url: (sig.signer as { id: string; image_url?: string }).image_url,
        } : undefined,
      }));

      const totalPages = Math.ceil((count || 0) / limit);

      return res.status(200).json(
        successResponse({
          signatures: transformedSignatures,
          pagination: {
            page,
            limit,
            total: count || 0,
            totalPages,
            hasMore: page < totalPages,
          },
        })
      );
    } catch (error) {
      console.error("Signatures GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (method === "POST") {
    try {
      const bodyResult = CreateSignatureSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const {
        first_name,
        last_name,
        email,
        display_name,
        is_public,
        comment,
        referrer_code,
      } = bodyResult.data;

      // Generate display name if not provided
      const finalDisplayName =
        display_name ||
        (is_public ? `${first_name} ${last_name.charAt(0)}.` : "Anonymous");

      // Try to find profile ID by email to link the signature to the user's profile
      let signerId: string | null = null;
      const { data: profile } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", email.toLowerCase())
        .single();

      if (profile) {
        signerId = profile.id;
      }

      // Check if email already signed this campaign
      const { data: existingSignature } = await supabase
        .from("campaign_signatures")
        .select("id, invite_code")
        .eq("campaign_id", campaignId)
        .eq("email", email.toLowerCase())
        .single();

      if (existingSignature) {
        // If we found a profile but existing signature isn't linked, link it now
        if (signerId) {
          await supabase
            .from("campaign_signatures")
            .update({ signer_id: signerId })
            .eq("id", existingSignature.id)
            .is("signer_id", null);
        }

        // Return existing signature info (idempotent)
        return res.status(200).json(
          successResponse({
            id: existingSignature.id,
            campaign_id: campaignId,
            display_name: finalDisplayName,
            is_public,
            invite_code: existingSignature.invite_code,
            first_name,
            already_signed: true,
          } as CreateCampaignSignatureResponse & { already_signed: boolean })
        );
      }

      // Create new signature using RPC function
      const { data: result, error: createError } = await supabase.rpc(
        "create_campaign_signature",
        {
          p_campaign_id: campaignId,
          p_first_name: first_name,
          p_last_name: last_name,
          p_email: email.toLowerCase(),
          p_display_name: finalDisplayName,
          p_is_public: is_public,
          p_comment: comment || null,
          p_referrer_code: referrer_code || null,
          p_signer_id: signerId,
        }
      );

      if (createError) {
        console.error("Error creating signature:", createError);

        // Handle unique constraint violation (race condition)
        if (createError.code === "23505") {
          return res
            .status(409)
            .json(errorResponse("You have already signed this campaign"));
        }

        return res
          .status(500)
          .json(errorResponse("create_signature_failed", "Error creating signature. Please try again."));
      }

      if (!result || result.length === 0) {
        return res.status(500).json(errorResponse("Failed to create signature"));
      }

      const signature = result[0];

      return res.status(201).json(
        successResponse({
          id: signature.id,
          campaign_id: signature.campaign_id,
          display_name: signature.display_name,
          is_public: signature.is_public,
          invite_code: signature.invite_code,
          first_name,
          created_at: signature.created_at,
        } as CreateCampaignSignatureResponse)
      );
    } catch (error) {
      console.error("Signatures POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
