import {
  createBackendServiceRoleClient,
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";
import { getAllAuthUserProfileId } from "@/utils/authServer";

// ============================================================================
// Nomination Signature Feature Toggle API
// POST: Toggle featured status for a signature (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  signatureId: z.string().uuid("Invalid signature ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  if (method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  try {
    const authSupabase = createBackendSupabaseClient(req);
    const requesterProfileId = await getAllAuthUserProfileId(req, authSupabase);

    const { data: requesterProfile, error: requesterProfileError } = await authSupabase
      .from("profiles")
      .select("email")
      .eq("id", requesterProfileId)
      .single();

    if (requesterProfileError) {
      console.error("[podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/feature] fetch requester profile failed", requesterProfileError);
      return res
        .status(500)
        .json(errorResponse("fetch_requester_profile_failed", "Couldn't fetch requester profile. Please try again."));
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res
        .status(403)
        .json(errorResponse("Admin access required. Only @dlogos.xyz accounts can feature signatures."));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Authentication failed";
    if (message.includes("Auth error")) {
      console.error("[podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/feature] auth failed", error);
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }
    console.error("Signature feature admin check error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }

  // Use service role client for admin operations to bypass RLS
  const adminSupabase = createBackendServiceRoleClient();

  // Validate query parameters
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle, signatureId } = queryResult.data;
  // All nomination tables store @-prefixed lowercase handles (migration 20260429000000).
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  try {

    // Get current signature
    const { data: signature, error: fetchError } = await adminSupabase
      .from("nomination_signatures")
      .select("id, is_featured")
      .eq("id", signatureId)
      .eq("podcast_id", podcastId)
      .ilike("x_handle", normalizedHandle)
      .single();

    if (fetchError || !signature) {
      return res.status(404).json(errorResponse("Signature not found"));
    }

    // Toggle featured status
    const newFeaturedStatus = !signature.is_featured;

    const { error: updateError } = await adminSupabase
      .from("nomination_signatures")
      .update({ is_featured: newFeaturedStatus })
      .eq("id", signatureId);

    if (updateError) {
      console.error("Error updating signature:", updateError);
      return res
        .status(500)
        .json(errorResponse("update_signature_failed", "Couldn't update signature. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        id: signatureId,
        is_featured: newFeaturedStatus,
      })
    );
  } catch (error) {
    console.error("Feature toggle error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
