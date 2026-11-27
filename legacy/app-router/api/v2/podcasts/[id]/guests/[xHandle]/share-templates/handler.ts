import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import {
  listNominationShareTemplates,
  type NominationShareTemplate,
} from "@/services/shareTemplates";
import { sendServiceResult } from "@/lib/api/serviceResult";

/**
 * The hero carousel's public read, served from `custom_share_templates` by
 * services/shareTemplates (see its header for why this public route uses the
 * service-role client and why the wire shape is frozen). `withPublicReadApi`
 * still rate-limits.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<NominationShareTemplate[]>>
) {
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("method_not_allowed", "That request could not be handled."));
  }

  const result = await listNominationShareTemplates(createBackendServiceRoleClient(), {
    podcastId: String(req.query.id ?? ""),
    identifier: String(req.query.xHandle ?? ""),
  });
  return sendServiceResult(res, result);
}
