import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { autoseedMissing, type AutoseedResult, type AutoseedTarget } from "@/services/seeding/autoseed";
import { sendServiceResult } from "@/lib/api/serviceResult";

// POST /api/v2/autoseed: fired from page views (hooks/useAutoSeedMissingInfo) to seed a page's
// missing topics and taxonomy; what it reads, queues and refuses is services/seeding/autoseed.

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<AutoseedResult>>) {
  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("method_not_allowed", "That action isn't supported here."));
  }
  const { podcastId, speakerXHandle, profileId } = (req.body ?? {}) as AutoseedTarget;
  return sendServiceResult(res, await autoseedMissing(createBackendServiceRoleClient(), { podcastId, speakerXHandle, profileId }));
}

export default async function route(req: NextApiRequest, res: NextApiResponse<ApiResponse<AutoseedResult>>) {
  // No auth — page views are anonymous by design — but this DOES apply rate limiting
  // and CORS, neither of which the endpoint had before.
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
  });
  if (!security || !("success" in security) || !security.success) return;
  return handler(req, res);
}
