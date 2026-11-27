// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/podcasts/[id]/featured-episodes 404s. Its logic lives in services/featuredEpisodes getFeaturedEpisodesForEdit, called in process by featuredEpisodesForEditAction (app/_shared/admin/seedingActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { requireHubAccess } from "@/lib/api/adminGate";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { getFeaturedEpisodesForEdit } from "@/services/featuredEpisodes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const podcastIdOf = (req: NextApiRequest): string => String(req.query.id ?? "");

/**
 * GET — the podcast's featured episodes with their whole breakdown, for the Admin
 * Hub's Manage Featured Episode section: a dLogos admin, or a manager of this
 * podcast (`requireHubAccess`). Writes go through /api/v2/admin/manage
 * (SEED_SECTIONS.featured_episode), never here.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    allowedMethods: ["GET"],
    podcastId: () => (UUID_RE.test(podcastIdOf(req)) ? podcastIdOf(req) : null),
  });
  if (!gate) return;
  // Manage reloads right after a save; a cached read would show the pre-save rows.
  res.setHeader("Cache-Control", "no-store, must-revalidate");

  const podcastId = podcastIdOf(req);
  if (!UUID_RE.test(podcastId)) {
    res.status(400).json(errorResponse("invalid_podcast_id", "That podcast couldn't be found."));
    return;
  }
  sendServiceResult(res, await getFeaturedEpisodesForEdit(gate.serviceClient, podcastId));
}
