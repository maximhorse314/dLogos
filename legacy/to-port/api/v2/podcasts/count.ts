import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";

/**
 * Count endpoint for podcasts
 * 
 * GET /api/v2/podcasts/count
 * 
 * Returns the total count of podcasts
 * 
 * Response Format:
 * { count: number }
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ count: number }>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  try {
    const { count, error } = await supabase
      .from("podcasts")
      .select("*", { count: "estimated", head: true });

    if (error) {
      console.error("Error fetching podcasts count:", error);
      return res.status(500).json(
        errorResponse("fetch_podcasts_count_failed", "Couldn't fetch podcasts count. Please try again.")
      );
    }

    return res.status(200).json(
      successResponse({
        count: count || 0
      })
    );

  } catch (error) {
    console.error("Error fetching podcasts count:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
