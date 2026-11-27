import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { errorResponse } from "@/utils/apiHelpers";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import { addHubNote, listHubNotes } from "@/services/admin";
import type { ApiResponse } from "@/types/api";

/**
 * GET  /api/v2/admin/hub/notes?kind=&podcast=&profile=
 * POST /api/v2/admin/hub/notes   { kind, podcastId, profileId, body }
 *
 * For /admin. The Admin Hub on App Router pages calls the same service through its Server
 * Actions (app/_shared/admin/hubActions.ts). The author is the gate's verified caller.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req)),
    allowedMethods: ["GET", "POST"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req);
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }
  if (req.method === "GET") return sendServiceResult(res, await listHubNotes(gate.serviceClient, ref));
  return sendServiceResult(res, await addHubNote(gate.serviceClient, ref, req.body, gate.adminEmail));
}
