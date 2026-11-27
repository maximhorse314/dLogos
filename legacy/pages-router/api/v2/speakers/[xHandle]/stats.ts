import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { z } from "zod";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { getSpeakerStats, type SpeakerStats } from "@/services/speakerNominations";

// ============================================================================
// Speaker Stats API
// GET: Returns signature-based stats for a speaker across all podcasts
// Uses nomination_signatures table — the aggregation is services/speakerNominations
// ============================================================================

const QuerySchema = z.object({
  // Slug-or-handle identifier, resolved via resolveNomineeIdentifier —
  // X-less speakers have no handle, only a slug.
  xHandle: z.string().trim().min(1, "Speaker identifier is required").max(100),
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

  const supabase = createBackendSupabaseClient(req);

  try {
    const queryResult = QuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid parameters: ${queryResult.error.issues.map(issue => issue.message).join(", ")}`)
      );
    }

    const { xHandle } = queryResult.data;

    // Resolve slug-or-handle to the profile; signatures are keyed by the
    // nominee_profile_id FK, which covers X-less nominees (x_handle NULL).
    const nominee = await resolveNomineeIdentifier(xHandle);
    if (!nominee) {
      return res.status(200).json(
        successResponse({
          x_handle: "",
          active_nominations: 0,
          total_signatures: 0,
          fan_count: 0,
        } satisfies SpeakerStats)
      );
    }

    return sendServiceResult(res, await getSpeakerStats(supabase, nominee));
  } catch (error) {
    console.error("[speaker-stats] Error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
