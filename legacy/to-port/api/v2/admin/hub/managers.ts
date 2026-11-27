import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { errorResponse } from "@/utils/apiHelpers";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import { addPodcastManager, listPodcastManagers, removePodcastManager } from "@/services/podcastManagers";
import type { ApiResponse } from "@/types/api";

/**
 * GET    /api/v2/admin/hub/managers?kind=podcast&podcast=<id>             → the podcast's managers
 * POST   /api/v2/admin/hub/managers   { kind: "podcast", podcastId, email } → add one
 * DELETE /api/v2/admin/hub/managers?kind=podcast&podcast=<id>&email=<addr> → remove one
 *
 * A dLogos admin OR an existing manager of the podcast may do all three — a
 * show brings its own people. Podcast refs only: the panel lives on the podcast
 * page's hub, and a manager's grant covers the nomination pages through it.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const source = req.method === "POST" ? "body" : "query";
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, source)),
    allowedMethods: ["GET", "POST", "DELETE"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req, source);
  if (!ref || ref.kind !== "podcast" || !ref.podcastId) {
    return res.status(400).json(errorResponse("bad_request", "That podcast could not be identified. Reload and try again."));
  }

  if (req.method === "GET") {
    return sendServiceResult(res, await listPodcastManagers(gate.serviceClient, ref.podcastId));
  }
  if (req.method === "POST") {
    const email = (req.body as Record<string, unknown> | undefined)?.email;
    return sendServiceResult(
      res,
      await addPodcastManager(gate.serviceClient, { podcastId: ref.podcastId, email, addedByEmail: gate.adminEmail }),
    );
  }
  const email = Array.isArray(req.query.email) ? req.query.email[0] : req.query.email;
  return sendServiceResult(res, await removePodcastManager(gate.serviceClient, { podcastId: ref.podcastId, email }));
}
