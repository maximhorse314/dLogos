import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { loadHottestNominations } from "@/services/hottestNominations";
import { z } from "zod";

// ============================================================================
// Hottest Nominations API
// GET: Returns hottest nominees across ALL podcasts
// Aggregates from nomination_signatures table, sorted by signatures in time period
// ============================================================================

const booleanQueryParam = (defaultValue: boolean = true) =>
  z.preprocess(
    (val) => val === "false" ? false : val === "true" ? true : defaultValue,
    z.boolean().default(defaultValue)
  );

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
  offset: z.coerce.number().int().min(0).default(0),
  days: z.coerce.number().int().min(1).max(365).default(7),
  include_nominee: booleanQueryParam(true),
  include_podcast: booleanQueryParam(true),
  sort_by: z.enum(["trending", "top", "new"]).default("trending"),
  max_per_podcast: z.coerce.number().int().min(1).max(20).default(20),
  // Comma-separated list of `${handle_lower_no_at}::${podcast_id}` keys to omit from the result
  // (used by /explore to hide admin-pinned items from the trending tail without punching holes
  // in pagination — see useExploreFeaturedNominations).
  exclude: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [])),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Use service role client to bypass RLS - this is a public read API
  const supabase = createBackendServiceRoleClient();

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${queryResult.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }

  return sendServiceResult(res, await loadHottestNominations(supabase, queryResult.data));
}
