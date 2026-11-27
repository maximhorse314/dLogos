import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { BatchVoteStatusBodySchema, loadBatchVoteStatus } from "@/services/voteStatus";

// ============================================================================
// Batch Vote Status API
// POST: Check if a user has voted for multiple nominations in one request.
// `include_counts: true` adds each pair's public vote total — see
// services/voteStatus for the operation.
// ============================================================================

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const bodyResult = BatchVoteStatusBodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${bodyResult.error.message}`));
  }

  const { email, nominations, include_counts } = bodyResult.data;
  const supabase = createBackendSupabaseClient(req);

  const result = await loadBatchVoteStatus(supabase, {
    email,
    nominations,
    includeCounts: include_counts,
  });
  return sendServiceResult(res, result);
}
