// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/post 404s. Its logic lives in services/milestones submitHubPost, called in process by submitHubPostAction (app/_shared/admin/milestoneActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { submitMilestonePost } from "@/services/opsRunner";
import { HubPostSchema } from "@/schemas/adminHub";
import type { ApiResponse } from "@/types/api";

/**
 * POST /api/v2/admin/hub/post
 *   { kind, podcastId?, profileId?, ruleKey?, text, cardUrl?, test }
 *
 * One hand-written post from the hub's composer, handed to ops-runner.
 *
 * ONLY EVER `manual`. The worker's endpoint also accepts `eventIds` — that path
 * belongs to the dispatcher (pg_cron -> Edge Function -> worker), and an admin
 * route that could pass a list of event ids would be a hand-operated way to
 * flush the pending backlog, which is exactly what the posting switch (and the
 * flip route's baselining) exists to prevent. Nothing here reads
 * `milestone_events` at all.
 *
 * ASYNC, and the response says so. Posting is a sequence of network calls to X,
 * so the worker returns a job id; the hub polls
 * `GET /api/v2/admin/hub/milestones` for the resulting row, because the ROW is
 * what an admin cares about (sent / failed / ambiguous), not the job.
 *
 * `postedBy` comes from the GATE. It is the only record of who posted from the
 * platform account, and a body-supplied one would be unfixable.
 *
 * The 280-character limit is checked here AND by the worker: this one answers
 * the admin who is standing there, the worker's is what keeps a post that
 * reaches it another way from going out over-length.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!gate) return;

  const parsed = HubPostSchema.safeParse(req.body);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.path.includes("text") && i.code === "too_big");
    return res
      .status(400)
      .json(
        errorResponse(
          "invalid_body",
          tooLong ? "That post is over 280 characters. Trim it and try again." : "That post could not be read. Check the text and the card link.",
        ),
      );
  }

  const { ruleKey, text, cardUrl, test, ...ref } = parsed.data;

  try {
    const result = await submitMilestonePost({
      manual: {
        entity: { kind: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null },
        ruleKey: ruleKey ?? null,
        text,
        cardUrl: cardUrl ?? null,
        test,
        postedBy: gate.adminEmail,
      },
      requestedBy: gate.adminEmail,
    });
    return res
      .status(202)
      .json(
        successResponse(
          { jobId: result.jobId, deduped: result.deduped, test },
          test ? "Queued as a test. Nothing goes to X." : "Queued.",
        ),
      );
  } catch (error) {
    // The worker's message can carry its own internals, so it is logged and not
    // returned (the envelope's `error` crosses the network).
    console.error("[admin/hub/post] submit failed:", error instanceof Error ? error.message : error);
    return res.status(502).json(errorResponse("post_failed", "Couldn't reach the poster. Nothing was sent. Try again."));
  }
}
