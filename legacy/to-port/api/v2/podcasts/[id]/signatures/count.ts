import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";

// ============================================================================
// Podcast Signatures Count API
// GET: Count total signatures for a podcast (optionally filtered by nomination)
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  x_handle: z.string().optional(),
});

interface CountResponse {
  count: number;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<CountResponse>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  try {
    // Validate query parameters
    const queryResult = QuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json(errorResponse(queryResult.error.errors[0].message));
    }
    const { id: podcastId, x_handle } = queryResult.data;

    const supabase = createBackendSupabaseClient(req);

    // Build query
    let query = supabase
      .from("nomination_signatures")
      .select("*", { count: "exact", head: true })
      .eq("podcast_id", podcastId);

    // Filter by specific nomination if provided.
    // `nomination_signatures.x_handle` is CHECK-constrained to @lowercase
    // (migration 20260429000000), so `.eq()` uses the composite index cleanly
    // — ~14x faster than `.ilike()` per prod EXPLAIN ANALYZE.
    if (x_handle) {
      query = query.eq("x_handle", formatTwitterHandle(x_handle)!);
    }

    const { count, error } = await query;

    if (error) {
      console.error("[Signatures Count] Database error:", error);
      return res.status(500).json(errorResponse("Failed to count signatures"));
    }

    return res.status(200).json(successResponse({ count: count || 0 }));
  } catch (error) {
    console.error("[Signatures Count] Unexpected error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
