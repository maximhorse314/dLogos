import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { getCatalystRallyCount, recordCatalystRally } from "@/services/catalystRallies";

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  catalystId: z.string().uuid("Invalid catalyst ID"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  if (method === "GET") {
    const security = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!security || !("success" in security) || !security.success) return;
  } else if (method === "POST") {
    // Public POST — no auth required; rally is intentionally low-friction.
    const security = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      requireAuth: false,
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!security || !("success" in security) || !security.success) return;
  } else {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }
  const { id: podcastId, xHandle, catalystId } = queryResult.data;
  const target = { podcastId, identifier: xHandle, catalystId };

  const adminSupabase = createBackendServiceRoleClient();

  // Both return the current count; POST records a rally first.
  const result =
    method === "POST"
      ? await recordCatalystRally(adminSupabase, { ...target, dedupeKey: req.body?.dedupe_key })
      : await getCatalystRallyCount(adminSupabase, target);

  return sendServiceResult(res, result);
}
