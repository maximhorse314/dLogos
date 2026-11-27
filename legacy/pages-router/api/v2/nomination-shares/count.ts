import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { NominationSharesCountSchema } from "@/schemas/nominationShare";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ count: number }>>
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate query parameters
    const queryValidation = NominationSharesCountSchema.safeParse(req.query);
    if (!queryValidation.success) {
      return res.status(400).json(
        errorResponse(
          `Invalid query parameters: ${queryValidation.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`
        )
      );
    }

    const { podcast_id, x_handle, nominee_profile_id, platform, sharer_id, days } =
      queryValidation.data;

    // Get count using RPC function
    const { data: count, error: countError } = await supabase.rpc("get_nomination_shares_count", {
      p_podcast_id: podcast_id || null,
      p_x_handle: x_handle || null,
      p_platform: platform || null,
      p_sharer_id: sharer_id || null,
      p_days: days || null,
      p_nominee_profile_id: nominee_profile_id || null,
    });

    if (countError) {
      // Logged, not returned: a driver message crosses the network and can
      // carry SQL and column names (CLAUDE.md, API response format).
      console.error("Error fetching share count:", countError);
      return res
        .status(500)
        .json(errorResponse("share_count_failed", "Couldn't load the share count."));
    }

    return res.status(200).json(successResponse({ count: count || 0 }));
  } catch (error) {
    console.error("Error fetching nomination shares count:", error);
    return res
      .status(500)
      .json(errorResponse("internal_error", "Couldn't load the share count."));
  }
}
