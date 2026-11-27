// DEPRECATED (architecture v2, 2026-10-12): replaced by services/polls, read in process by /polls and the podcast page. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { getPollBySlug, getViewerVote, isValidPollSlug } from "@/services/polls";
import { readServerIdentity } from "@/utils/serverIdentity";

/**
 * GET /api/v2/polls/[slug] — one poll.
 *
 * Keyed on SLUG, not id, so the permalink page and the API agree on a single
 * identifier and a shared link never has to carry a uuid.
 */
async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const security = await withPublicReadApi(req, res, { allowedMethods: ["GET"] });
  if (!security || !("success" in security) || !security.success) return;

  const raw = req.query.slug;
  const slug = Array.isArray(raw) ? raw[0] : raw;
  if (!slug || !isValidPollSlug(slug)) {
    return res.status(400).json(errorResponse("invalid_slug", "That poll link doesn't look right."));
  }

  try {
    const client = createBackendServiceRoleClient();
    const poll = await getPollBySlug(client, slug, { withVoters: true });
    if (!poll) {
      return res.status(404).json(errorResponse("poll_not_found", "That poll isn't available."));
    }

    // The viewer's own vote is per-request state, so it must not be cached with
    // the poll. Resolved separately and the response is marked private whenever
    // we looked a viewer up.
    const anonId = (Array.isArray(req.query.anon_id) ? req.query.anon_id[0] : req.query.anon_id) || null;
    let profileId: string | null = null;
    try {
      profileId = readServerIdentity(req)?.profile_id ?? null;
    } catch {
      profileId = null;
    }

    const votedOptionId =
      profileId || anonId ? await getViewerVote(client, poll.id, { profileId, anonId }) : null;

    res.setHeader(
      "Cache-Control",
      profileId || anonId ? "private, no-store" : "public, s-maxage=60, stale-while-revalidate=300",
    );
    return res.status(200).json(successResponse({ poll, viewer: { votedOptionId } }));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[polls] get failed:", detail);
    return res
      .status(500)
      .json(errorResponse("poll_read_failed", "Couldn't load that poll right now."));
  }
}

export default handler;
