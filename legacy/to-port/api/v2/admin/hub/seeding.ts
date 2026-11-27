import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { errorResponse } from "@/utils/apiHelpers";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import { hubSeedingStatus } from "@/services/admin";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/hub/seeding?kind=&podcast=&profile=: one page's seeding checklist
 * (`services/admin`, `hubSeedingStatus`). For /admin; the Admin Hub on App Router pages calls the
 * same service through its Server Actions.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req)),
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req);
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }
  return sendServiceResult(res, await hubSeedingStatus(gate.serviceClient, ref));
}
