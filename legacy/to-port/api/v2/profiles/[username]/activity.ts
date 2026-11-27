import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { ProfileActivityQuerySchema } from "@/schemas/profile";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { loadProfileActivity, type ProfileActivityData } from "@/services/profileActivity";

/**
 * User Activity API Endpoint
 * 
 * @description Retrieves comprehensive user activity data. Returns different data structure based on user type:
 * - For fans: the user's own paginated activity feed
 * - For KOLs: the activity around them (votes for them, favorites of them)
 * 
 * @route GET /api/v2/profiles/[username]/activity
 * @param {string} username - The username, x_handle or slug
 * 
 * @returns {ApiResponse<FanActivityData | KOLActivityData>} — see `loadProfileActivity`.
 * A failed feed read still answers 200, naming the failed part in `error`.
 * 
 * @security Public endpoint with rate limiting (10 requests per minute)
 * @access Public - No authentication required
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ProfileActivityData>>
) {
  // Apply security for public profile activity access
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  const supabase = createBackendSupabaseClient(req);

  if (method !== "GET") {
    return res.status(405).json(
      errorResponse(`Method ${method} Not Allowed`)
    );
  }

  // Validate and normalize username
  const validationResult = ProfileActivityQuerySchema.safeParse(req.query);

  if (!validationResult.success) {
    const errorMessage = validationResult.error.issues
      .map(issue => `${issue.path.join(".")}: ${issue.message}`)
      .join(", ");
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${errorMessage}`)
    );
  }

  const result = await loadProfileActivity(supabase, validationResult.data);
  return sendServiceResult(res, result);
}
