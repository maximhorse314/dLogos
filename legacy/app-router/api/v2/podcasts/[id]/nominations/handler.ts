import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { loadPodcastNominations } from "@/services/podcastNominations";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

// ============================================================================
// Podcast Nominations API (Signatures-based)
// GET: List nominations for a podcast with signature counts.
// The read lives in services/podcastNominations (see its header for the
// category rule); this route parses the query and sets the cache header.
// ============================================================================

/**
 * Helper to create a boolean field that properly parses query string values
 */
const booleanQueryParam = (defaultValue: boolean = true) =>
  z.preprocess(
    (val) => val === "false" ? false : val === "true" ? true : defaultValue,
    z.boolean().default(defaultValue)
  );

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  // Filter by specific nominee handle
  x_handle: z.string()
    .optional()
    .refine(
      (val) => !val || isValidTwitterHandle(val),
      { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val),
  // Filter by field category
  field: z.string().max(50).optional(),
  // Pagination
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  // Signatures pagination (for included signatures)
  page_signatures: z.coerce.number().int().min(1).default(1),
  limit_signatures: z.coerce.number().int().min(1).max(100).default(4),
  // Include flags
  include_nominee: booleanQueryParam(true),
  include_signatures: booleanQueryParam(true),
  include_podcast: booleanQueryParam(false),
  // Sorting
  sort_by: z.enum(["votes", "created_at"]).default("votes"),
  sort_desc: booleanQueryParam(true),
  // Time filter
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Use service role client to bypass RLS - this is a public read API
  // and nomination_signatures RLS blocks anon reads on deployed environments
  const supabase = createBackendServiceRoleClient();

  try {
    const queryResult = QuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid parameters: ${queryResult.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`)
      );
    }

    const { id: podcastId, ...params } = queryResult.data;
    const result = await loadPodcastNominations(supabase, { podcastId, ...params });

    // The leaderboard must reflect a vote the instant it's cast. A CDN cache here
    // (previously s-maxage=120) served a stale list after voting: newly-voted
    // nominees were missing for up to ~2 min while the count/activity endpoints
    // (which are never cached) already showed them, so the leaderboard appeared to
    // "lose" nominations. Match those sibling endpoints — always revalidate. The
    // RPC aggregates DB-side (GROUP BY), so per-request cost is cheap.
    if (result.body.success) {
      res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    }
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Nominations GET error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
