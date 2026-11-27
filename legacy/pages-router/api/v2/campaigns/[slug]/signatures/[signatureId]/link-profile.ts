import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  signatureId: z.string().uuid("Invalid signature ID"),
});

const LinkProfileSchema = z.object({
  profile_id: z.string().uuid("Invalid profile ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply security for PATCH
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PATCH", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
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

  const { slug, signatureId } = queryResult.data;

  // Verify signature belongs to this campaign
  const { data: signature, error: sigError } = await supabase
    .from("campaign_signatures")
    .select(
      `
      id,
      campaign_id,
      email,
      signer_id,
      campaigns!campaign_id (
        slug
      )
    `
    )
    .eq("id", signatureId)
    .single();

  if (sigError || !signature) {
    return res.status(404).json(errorResponse("Signature not found"));
  }

  // Supabase returns the relation as an object when using .single()
  const campaign = signature.campaigns as unknown as { slug: string } | null;
  if (!campaign || campaign.slug !== slug) {
    return res
      .status(404)
      .json(errorResponse("Signature not found for this campaign"));
  }

  if (method === "PATCH") {
    try {
      const bodyResult = LinkProfileSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(`Invalid request body: ${bodyResult.error.message}`)
          );
      }

      const { profile_id } = bodyResult.data;

      // Check if signature is already linked
      if (signature.signer_id) {
        // Already linked - return success (idempotent)
        return res.status(200).json(
          successResponse({
            message: "Signature already linked to a profile",
            already_linked: true,
          })
        );
      }

      // Verify the profile exists and has matching email
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, email")
        .eq("id", profile_id)
        .single();

      if (profileError || !profile) {
        return res.status(404).json(errorResponse("Profile not found"));
      }

      // Verify email matches (case-insensitive)
      if (
        profile.email?.toLowerCase() !== signature.email?.toLowerCase()
      ) {
        return res
          .status(400)
          .json(errorResponse("Profile email does not match signature email"));
      }

      // Update signature with signer_id
      const { error: updateError } = await supabase
        .from("campaign_signatures")
        .update({
          signer_id: profile_id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", signatureId)
        .is("signer_id", null); // Only update if not already linked

      if (updateError) {
        console.error("Error linking profile:", updateError);
        return res
          .status(500)
          .json(errorResponse("link_profile_failed", "Error linking profile. Please try again."));
      }

      return res.status(200).json(
        successResponse({
          message: "Profile linked to signature successfully",
        })
      );
    } catch (error) {
      console.error("Link profile error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
