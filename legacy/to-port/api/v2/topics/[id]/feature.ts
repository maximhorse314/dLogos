import {
  createBackendServiceRoleClient,
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { getAllAuthUserProfileId } from "@/utils/authServer";

// ============================================================================
// Topic Feature Toggle API
// POST: Toggle featured status for a topic (admin only)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid topic ID"),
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
      console.error("[topics/[id]/feature] Failed to fetch requester profile", requesterProfileError);
      return res
        .status(500)
        .json(errorResponse("fetch_requester_profile_failed", "Failed to fetch requester profile. Please try again."));
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res
        .status(403)
        .json(errorResponse("Admin access required. Only @dlogos.xyz accounts can feature topics."));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Authentication failed";
    if (message.includes("Auth error")) {
      return res.status(401).json(errorResponse(`Unauthorized: ${message}`));
    }
    console.error("Topic feature admin check error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }

  // Validate query parameters
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: topicId } = queryResult.data;

  try {
    // Admin access is already verified above (dLogos email). Use service role
    // for the read+write so RLS admin policy quirks on `topics` can't silently
    // drop the UPDATE (PostgREST returns success even when RLS filters out
    // every row, so a working-looking request would leave is_featured
    // untouched).
    const serviceClient = createBackendServiceRoleClient();

    const { data: topic, error: fetchError } = await serviceClient
      .from("topics")
      .select("id, is_featured")
      .eq("id", topicId)
      .single();

    if (fetchError || !topic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    // Toggle featured status
    const newFeaturedStatus = !topic.is_featured;

    const { data: updated, error: updateError } = await serviceClient
      .from("topics")
      .update({ is_featured: newFeaturedStatus })
      .eq("id", topicId)
      .select("id, is_featured")
      .single();

    if (updateError || !updated) {
      console.error("Error updating topic:", updateError);
      return res
        .status(500)
        .json(errorResponse("update_topic_failed", "Error updating topic. Please try again."));
    }

    return res.status(200).json(
      successResponse({
        id: updated.id,
        is_featured: updated.is_featured,
      })
    );
  } catch (error) {
    console.error("Feature toggle error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
