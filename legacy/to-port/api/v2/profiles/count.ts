import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";

/**
 * Count endpoint for profiles (fans)
 * 
 * GET /api/v2/profiles/count
 * 
 * Returns the total count of profiles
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
      .from("profiles")
      .select("*", { count: "exact", head: true });

    if (error) {
      console.error("Error fetching profiles count:", error);
      return res.status(500).json(
        errorResponse("fetch_profiles_count_failed", "Couldn't fetch profiles count. Please try again.")
      );
    }

    return res.status(200).json(
      successResponse({
        count: count || 0
      })
    );

  } catch (error) {
    console.error("Error fetching profiles count:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

