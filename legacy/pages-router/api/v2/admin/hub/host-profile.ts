// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/host-profile 404s. Its logic lives in services/podcastHosts createHostProfile, called in process by createHostProfileAction (app/_shared/admin/hubActions.ts). See docs/features/api/route-ledger.md.
// POST /api/v2/admin/hub/host-profile { podcastId, name, x_handle?, image_url? }
// A Podcast Hosts card's "Add manually": creates (or, for a known X handle, finds) the
// host's speaker profile so the card can link it. Hub access for that podcast (a dLogos
// admin or its manager). See services/podcastHosts.createHostProfile.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { requireHubAccess } from "@/lib/api/adminGate";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { createHostProfile } from "@/services/podcastHosts";

const podcastIdOf = (req: NextApiRequest) => {
  const id = (req.body as Record<string, unknown> | undefined)?.podcastId;
  return typeof id === "string" && id ? id : null;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => podcastIdOf(req),
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  return sendServiceResult(
    res,
    await createHostProfile(gate.serviceClient, { name: body.name, x_handle: body.x_handle, image_url: body.image_url }),
  );
}
