import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import type { ApiResponse as Api } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { listPolls, type ListPollsFilters } from "@/admin-legacy/services/polls/queries";
import type { PollStatus } from "@/services/polls";

/**
 * GET /api/v2/admin/polls — every poll, any status, with the model's evidence.
 *
 * The admin list differs from the public one in exactly two ways, and both
 * matter: it is not restricted to open/decided, and it carries `evidence` and
 * `needs_link` so the reviewer can see what the poll was written from and which
 * options never resolved to a dLogos page.
 */
const ALL_STATUSES: PollStatus[] = ["open", "draft", "hidden", "decided", "archived"];

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res as NextApiResponse<Api>, { allowedMethods: ["GET"] });
  if (!gate) return;

  try {
    const q = req.query;
    const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
    const statusParam = str(q.status);

    const filters: ListPollsFilters = {
      status: statusParam ? ([statusParam] as PollStatus[]) : ALL_STATUSES,
      subjectType: str(q.subject_type),
      podcastId: str(q.podcast_id),
      category: str(q.category),
      limit: Number(str(q.limit) ?? 50),
      offset: Number(str(q.offset) ?? 0),
      sort: str(q.sort) === "most" ? "most" : "new",
    };

    const { polls, total } = await listPolls(gate.serviceClient, filters, { includeAdminFields: true });
    const shown = str(q.needs_link) === "true" ? polls.filter((p) => p.needsLink) : polls;

    return res.status(200).json(successResponse({ polls: shown, total }));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[admin/polls] list failed:", detail);
    return res.status(500).json(errorResponse("polls_list_failed", "Couldn't load polls."));
  }
}

export default handler;
