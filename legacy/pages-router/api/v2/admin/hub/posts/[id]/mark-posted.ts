// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/posts/[id]/mark-posted 404s. Its logic lives in services/milestones markHubPostPosted, called in process by markHubPostPostedAction (app/_shared/admin/milestoneActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { HubMarkPostedSchema } from "@/schemas/adminHub";
import { STALE_POSTING_MS } from "@/constants/milestone_registry";
import { parseTweetId } from "@/lib/api/hub/tweetUrl";
import type { ApiResponse } from "@/types/api";

/**
 * POST /api/v2/admin/hub/posts/[id]/mark-posted   { tweetUrl }
 *
 * The human half of the reconcile sweep. `ambiguous` means a send left the
 * worker and never answered, so the post may or may not be live on X; the sweep
 * resolves it by matching the account's timeline, and this is what an admin uses
 * when the sweep cannot (the tweet is older than the timeline page, or the
 * account posted enough to push it out).
 *
 * ONLY FROM `ambiguous`, OR from a `posting` row the worker abandoned, and that
 * is the point rather than a formality. A `sent` row already has its id; a
 * `failed` row is a post that definitely did not go out, so pointing it at a
 * tweet would attribute someone else's post to it. Both answer 409 with what the
 * row actually says.
 *
 * `posting` IS THE SAME UNKNOWN, once it is old enough. It is the row's first
 * state, written before the send; past `STALE_POSTING_MS` the process that wrote
 * it is gone and the reap treats it as `ambiguous` for exactly that reason. Only
 * boot and the half-hourly sweep run that reap, so between them an admin looking
 * at the tweet on X was refused a row that is, in every sense that matters, the
 * thing this route exists to resolve. YOUNGER than that it is refused, because a
 * send genuinely in flight is about to write its own answer, and a row with no
 * readable age is refused too — not knowing when it started is not evidence that
 * it was abandoned.
 *
 * The original `error` is KEPT. It is the record of why the outcome was unknown,
 * and a resolved row that claims the send was clean is a worse record than one
 * that says "we lost the answer, and here is the tweet it turned out to be".
 *
 * `posted_by` becomes the admin who resolved it — on an auto post that column is
 * otherwise null, and who vouched for the match is worth keeping.
 */
const IdSchema = z.string().uuid();

interface PostRow {
  id: string;
  status: string;
  is_test: boolean;
  created_at: string | null;
}

/** True only for a row this route may resolve: unknown outcome, and settled. */
function isResolvable(post: PostRow, now: number): boolean {
  if (post.status === "ambiguous") return true;
  if (post.status !== "posting") return false;
  const startedAt = post.created_at ? new Date(post.created_at).getTime() : NaN;
  return Number.isFinite(startedAt) && now - startedAt > STALE_POSTING_MS;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const id = IdSchema.safeParse(Array.isArray(req.query.id) ? req.query.id[0] : req.query.id);
  if (!id.success) {
    return res.status(400).json(errorResponse("bad_request", "That post could not be identified. Reload and try again."));
  }

  const body = HubMarkPostedSchema.safeParse(req.body);
  const tweetId = body.success ? parseTweetId(body.data.tweetUrl) : null;
  if (!tweetId) {
    return res
      .status(400)
      .json(errorResponse("bad_tweet_url", "That does not look like a link to a tweet. Paste the post's URL from X."));
  }

  try {
    const { data, error: readError } = await gate.serviceClient
      .from("milestone_posts")
      .select("id, status, is_test, created_at")
      .eq("id", id.data)
      .maybeSingle();
    if (readError) {
      console.error("[admin/hub/mark-posted] read failed:", readError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }
    const post = data as PostRow | null;
    if (!post) {
      return res.status(404).json(errorResponse("not_found", "That post is no longer here. Reload the page."));
    }
    if (!isResolvable(post, Date.now())) {
      return res
        .status(409)
        .json(
          errorResponse(
            "not_ambiguous",
            post.status === "sent"
              ? "That post already has its tweet."
              : `Only a post whose outcome is unknown can be marked posted. This one is ${post.status}.`,
          ),
        );
    }

    const { data: updated, error: writeError } = await gate.serviceClient
      .from("milestone_posts")
      .update({ status: "sent", tweet_id: tweetId, posted_by: gate.adminEmail })
      .eq("id", post.id)
      // The status is re-checked in the WHERE so a sweep that resolved this row a
      // second ago wins the race instead of being overwritten by the paste — and
      // it is the status this request READ, so a `posting` row the reap moved to
      // `ambiguous` in between matches nothing and answers 409 rather than
      // landing on top of the id the sweep just found.
      .eq("status", post.status)
      // And `select` is what makes that guard VISIBLE. Without it the update
      // matching nothing is indistinguishable from a clean save, and the admin
      // is told their paste landed when the row already carried another id.
      .select("id");
    if (writeError) {
      console.error("[admin/hub/mark-posted] write failed:", writeError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }
    if (!updated || (updated as unknown[]).length === 0) {
      return res.status(409).json(errorResponse("already_resolved", "That post was already resolved. Reload."));
    }

    return res
      .status(200)
      .json(successResponse({ id: post.id, status: "sent", tweetId }, "Marked as posted."));
  } catch (error) {
    console.error("[admin/hub/mark-posted] POST error:", error);
    return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
  }
}
