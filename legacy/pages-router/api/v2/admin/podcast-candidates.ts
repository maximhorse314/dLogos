// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/podcast-candidates 404s. Its logic lives in services/seeding podcastCandidatesBlock, called in process by podcastCandidatesAction (app/_shared/admin/seedingActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireHubAccess } from "@/lib/api/adminGate";
import { fetchCandidatePodcasts, formatCandidatePodcasts } from "@/services/seeding/candidatePodcasts";

// GET ?podcast_id=… → the formatted "candidate podcasts" block (real dLogos shows,
// category-matched + popularity-ranked) used by the similar-podcasts prompt. The
// server generate path hydrates this inline (buildSeedVariables); this endpoint
// gives the CLIENT copy-prompt flow (PasteFromAIPanel) the SAME grounded list
// so a manually-run prompt also returns slugs that resolve to real pages.
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => (typeof req.query.podcast_id === "string" ? req.query.podcast_id.trim() : null),
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
  });
  if (!gate) return;
  const { serviceClient } = gate;
  res.setHeader("Cache-Control", "no-store, must-revalidate");

  const podcastId = typeof req.query.podcast_id === "string" ? req.query.podcast_id.trim() : "";
  if (!podcastId) {
    res.status(400).json(errorResponse("podcast_id is required"));
    return;
  }

  try {
    const { data: podcast } = await serviceClient
      .from("podcasts")
      .select("categories")
      .eq("id", podcastId)
      .maybeSingle();
    const categories = Array.isArray((podcast as { categories?: unknown } | null)?.categories)
      ? ((podcast as { categories: unknown[] }).categories.filter((c) => typeof c === "string") as string[])
      : [];
    const candidates = await fetchCandidatePodcasts(serviceClient, podcastId, categories);
    res.status(200).json(
      successResponse({ block: formatCandidatePodcasts(candidates), count: candidates.length }),
    );
  } catch (err) {
    console.error("[admin/podcast-candidates] podcast candidates load failed", err);
    res.status(500).json(errorResponse("podcast_candidates_load_failed", "Couldn't load podcast candidates. Please try again."));
  }
}
