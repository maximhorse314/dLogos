// DEPRECATED (architecture v2, 2026-10-12): replaced by services/polls, read in process by /polls and the podcast page. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { listPolls, type ListPollsFilters } from "@/services/polls";

/**
 * GET /api/v2/polls — the public poll list.
 *
 * Filterable by subject so a podcast page can ask for its own polls with the
 * same route the index uses. Only `open` and `decided` polls are ever returned;
 * hiding a poll removes it from every surface at once.
 */
async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const security = await withPublicReadApi(req, res, { allowedMethods: ["GET"] });
  if (!security || !("success" in security) || !security.success) return;

  try {
    const q = req.query;
    const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
    const num = (v: string | string[] | undefined) => {
      const raw = str(v);
      const n = raw == null ? NaN : Number(raw);
      return Number.isFinite(n) ? n : undefined;
    };

    const filters: ListPollsFilters = {
      subjectType: str(q.subject_type),
      podcastId: str(q.podcast_id),
      speakerId: str(q.speaker_id),
      nominationId: str(q.nomination_id),
      category: str(q.category),
      limit: num(q.limit),
      offset: num(q.offset),
      sort: str(q.sort) === "new" ? "new" : "most",
    };

    const client = createBackendServiceRoleClient();
    const { polls, total } = await listPolls(client, filters, { withVoters: true });

    // Short, because vote counts move. Longer than zero, because the index is a
    // browse surface that a crawler and a cold visitor both hit.
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json(successResponse({ polls, total }));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[polls] list failed:", detail);
    return res
      .status(500)
      .json(errorResponse("polls_list_failed", "Couldn't load polls right now. Please try again."));
  }
}

export default handler;
