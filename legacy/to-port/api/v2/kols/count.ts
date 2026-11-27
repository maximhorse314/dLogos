import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";

/**
 * Count endpoint for KOLs (speakers)
 *
 * GET /api/v2/kols/count
 *
 * Returns the total count of discoverable speaker profiles (KOLs).
 * Uses the speaker-discovery OR-filter (profile_type='reserved' OR node_type='kol')
 * so the number is stable across claim events: a scraped profile that gets claimed
 * flips from profile_type='reserved' to node_type='kol', staying in the count.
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
      .select("*", { count: "exact", head: true })
      .or("profile_type.eq.reserved,node_type.eq.kol");

    if (error) {
      console.error("Error fetching KOLs count:", error);
      return res.status(500).json(
        errorResponse("fetch_kols_count_failed", "Couldn't fetch KOLs count. Please try again.")
      );
    }

    return res.status(200).json(
      successResponse({
        count: count || 0
      })
    );

  } catch (error) {
    console.error("Error fetching KOLs count:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
