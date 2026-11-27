import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";

// ============================================================================
// Nomination Signer Stats API
// GET: Get stats for a returning signer ("You Started Something" banner data)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  email: z.string().email("Invalid email").optional(),
});

interface SignerStats {
  signature_id: string;
  signature_number: number;
  total_signatures: number;
  signatures_since_you: number;
  invite_code: string;
  share_views: number;
  signed_at: string;
  next_milestone: number | null;
  signatures_to_milestone: number | null;
  days_since_signed: number;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  // Validate query parameters
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle, email: queryEmail } = queryResult.data;
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  try {
    // Get current user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return res.status(401).json(errorResponse("Authentication required"));
    }

    // Get user email (or use provided email)
    let userEmail: string;
    if (queryEmail) {
      userEmail = queryEmail;
    } else {
      if (!user.email) {
        return res.status(400).json(errorResponse("Email not found"));
      }
      userEmail = user.email;
    }

    // Call RPC function to get signer stats
    const { data: stats, error: statsError } = await supabase.rpc(
      "get_nomination_signer_stats",
      {
        p_podcast_id: podcastId,
        p_x_handle: normalizedHandle,
        p_email: userEmail.toLowerCase(),
      }
    );

    if (statsError) {
      console.error("Error getting signer stats:", statsError);
      return res
        .status(500)
        .json(errorResponse("get_stats_failed", "Couldn't get stats. Please try again."));
    }

    if (!stats || stats.length === 0) {
      return res.status(404).json(errorResponse("You have not signed this petition"));
    }

    const stat = stats[0];

    // Calculate days since signed
    const signedAt = new Date(stat.signed_at);
    const now = new Date();
    const daysSinceSigned = Math.floor(
      (now.getTime() - signedAt.getTime()) / (1000 * 60 * 60 * 24)
    );

    const response: SignerStats = {
      signature_id: stat.signature_id,
      signature_number: stat.signature_number,
      total_signatures: stat.total_signatures,
      signatures_since_you: stat.signatures_since_you,
      invite_code: stat.invite_code,
      share_views: stat.share_views,
      signed_at: stat.signed_at,
      next_milestone: stat.next_milestone,
      signatures_to_milestone: stat.signatures_to_milestone,
      days_since_signed: daysSinceSigned,
    };

    return res.status(200).json(successResponse(response));
  } catch (error) {
    console.error("Signer stats error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
