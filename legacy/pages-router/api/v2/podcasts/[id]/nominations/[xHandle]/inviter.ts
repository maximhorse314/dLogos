import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { findPublicInviter } from "@/services/nominationInviterService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { sendServiceResult } from "@/lib/api/serviceResult";
import type { ApiResponse } from "@/types/api";

export type { InviterData } from "@/services/nominationInviterService";

/**
 * GET /api/v2/podcasts/:id/nominations/:xHandle/inviter?code=<invite code>
 *
 * Who shared the link a visitor arrived on (`services/nominationInviterService`, which says
 * what may leave the server). The code is the sharer's own invite code, which they put in the
 * URL themselves (?ref=). The request-scoped client keeps RLS on the read.
 */

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid nominee"),
  code: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, "Invalid invite code"),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withPublicReadApi(req, res, { allowedMethods: ["GET", "OPTIONS"] });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("method_not_allowed", "This action is not supported."));
  }

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_query", "That invite link is not valid."));
  }
  const { id: podcastId, xHandle, code } = parsed.data;

  const result = await findPublicInviter(createBackendSupabaseClient(req), { podcastId, nomineeKey: xHandle, code });
  // The same code always resolves to the same person; a short CDN cache is safe.
  if (result.body.success) res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  return sendServiceResult(res, result);
}
