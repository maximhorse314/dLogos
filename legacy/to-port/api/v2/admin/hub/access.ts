// DEPRECATED (architecture v2, 2026-10-13): replaced by hubAccessAction (app/_shared/admin/hubActions.ts over services/admin). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { readHubAccess } from "@/lib/api/adminGate";
import { successResponse } from "@/utils/apiHelpers";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/hub/access?kind=&podcast=&profile=  → { viewer: "admin" | "manager" | null }
 *
 * The page's hub island asks this after hydration, so no page renders the hub
 * button on the server and no page read depends on who is looking. It decides
 * nothing by itself: every hub route re-checks the same grant
 * (`requireHubAccess`). `null` is a 200 — for almost every signed-in reader it
 * is the normal answer, not an error.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const access = await readHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, "query")),
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!access) return;
  // Per viewer: never let the global /api GET cache rule replay one person's answer.
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json(successResponse(access));
}
