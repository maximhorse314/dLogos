// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/posts/[id]/retry 404s. Its logic lives in services/milestones retryHubPost, called in process by retryHubPostAction (app/_shared/admin/milestoneActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { submitMilestonePost } from "@/services/opsRunner";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import type { ApiResponse } from "@/types/api";

/**
 * POST /api/v2/admin/hub/posts/[id]/retry
 *
 * Send a post's text again, as a fresh manual post.
 *
 * NOTHING IS REPLAYED IN PLACE. The old row keeps its terminal status and its
 * error, because that is the record of what happened, and a row rewritten into
 * `posting` would erase the only evidence of the first attempt. What goes to the
 * worker is a NEW manual submission (`source = 'manual'`, `posted_by` = the
 * admin), so the pair reads as "this failed, then a person sent it again". The
 * old row is annotated with who retried it and when — appended to `error`, never
 * over it.
 *
 * `failed` AND `ambiguous`, and the difference matters enough to say it in the
 * response. `failed` means the request never left, so a retry cannot duplicate
 * anything. `ambiguous` means the outcome was never learned, so a retry MIGHT be
 * a second post — the poster refuses to retry those on its own for exactly that
 * reason, and this route is the admin overriding it deliberately. The safer
 * first move is the reconcile sweep or mark-posted; the message says so.
 *
 * BUT A FAILED POST IS NOT ALWAYS FINISHED. When the send threw before the
 * request left, the poster leaves the EVENT `pending` (attempts + 1) and the
 * next dispatch picks it up — so between the failure and that retry there is a
 * window where a hand retry and the worker's own would both post. The row's
 * `event_id` is what closes it: while the linked event is `pending` or
 * `claimed`, this refuses and says the poster has it. Only an event that has
 * settled (`done`/`failed`/`baseline`), or a manual post with no event at all,
 * can be sent again from here.
 *
 * A double-click cannot double-post: the worker's dedupe key for a manual
 * submission hashes (postedBy, text, cardUrl), so the second click collapses
 * into the job already in flight.
 *
 * IT NEVER TOUCHES `milestone_events`. A retry re-sends ONE post's text; it does
 * not claim, release or re-queue anything from the pending backlog.
 */
const IdSchema = z.string().uuid();

const RETRYABLE = new Set(["failed", "ambiguous"]);

/** An event in these states is still the poster's; it may yet post by itself. */
const LIVE_EVENT_STATUSES = new Set(["pending", "claimed"]);

interface PostRow {
  id: string;
  event_id: string | null;
  rule_key: string | null;
  entity_type: "podcast" | "speaker" | "nomination";
  podcast_id: string | null;
  profile_id: string | null;
  content: string;
  card_url: string | null;
  is_test: boolean;
  status: string;
  error: string | null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!gate) return;

  const id = IdSchema.safeParse(Array.isArray(req.query.id) ? req.query.id[0] : req.query.id);
  if (!id.success) {
    return res.status(400).json(errorResponse("bad_request", "That post could not be identified. Reload and try again."));
  }

  try {
    const { data, error: readError } = await gate.serviceClient
      .from("milestone_posts")
      .select("id, event_id, rule_key, entity_type, podcast_id, profile_id, content, card_url, is_test, status, error")
      .eq("id", id.data)
      .maybeSingle();
    if (readError) {
      console.error("[admin/hub/retry] read failed:", readError);
      return res.status(500).json(errorResponse("retry_failed", "That did not go through. Try again."));
    }
    const post = data as PostRow | null;
    if (!post) {
      return res.status(404).json(errorResponse("not_found", "That post is no longer here. Reload the page."));
    }
    if (!RETRYABLE.has(post.status)) {
      return res
        .status(409)
        .json(
          errorResponse(
            "not_retryable",
            post.status === "sent"
              ? "That post is already live. Use the composer to write a new one."
              : `Only a failed post can be sent again. This one is ${post.status}.`,
          ),
        );
    }

    // The duplicate window. A `failed` row whose event is still `pending` or
    // `claimed` is queued for the poster's OWN retry, and posting it by hand now
    // would be the second copy this whole system is built to avoid.
    if (post.event_id) {
      const { data: eventData, error: eventError } = await gate.serviceClient
        .from("milestone_events")
        .select("status")
        .eq("id", post.event_id)
        .maybeSingle();
      if (eventError) {
        console.error("[admin/hub/retry] event read failed:", eventError);
        return res.status(500).json(errorResponse("retry_failed", "That did not go through. Try again."));
      }
      const eventStatus = (eventData as { status: string } | null)?.status ?? null;
      if (eventStatus && LIVE_EVENT_STATUSES.has(eventStatus)) {
        return res
          .status(409)
          .json(errorResponse("event_live", "The poster will retry this one itself. Wait for it to settle."));
      }
    }

    // Submit FIRST, annotate after: the annotation is a claim about something
    // that happened, so it must not be written before it has.
    const result = await submitMilestonePost({
      manual: {
        entity: { kind: post.entity_type, podcastId: post.podcast_id, profileId: post.profile_id },
        ruleKey: (post.rule_key as MilestoneRuleKey | null) ?? null,
        text: post.content,
        cardUrl: post.card_url,
        // The original's mode, not a new decision: a rehearsal retried live would
        // send something nobody chose to send.
        test: post.is_test,
        postedBy: gate.adminEmail,
      },
      requestedBy: gate.adminEmail,
    });

    // Best-effort audit. A failure here loses the annotation, never the retry
    // that already went — and the new post row carries the admin's email anyway.
    //
    // NOT when the submission deduped: that means an identical job is already in
    // flight and this click sent nothing, so a second "retried by" line would
    // count one retry twice on the record.
    if (!result.deduped) {
      const note = `retried by ${gate.adminEmail} at ${new Date().toISOString()}`;
      const { error: noteError } = await gate.serviceClient
        .from("milestone_posts")
        .update({ error: post.error ? `${post.error} · ${note}` : note })
        .eq("id", post.id);
      if (noteError) console.error("[admin/hub/retry] audit note failed:", noteError);
    }

    return res.status(202).json(
      successResponse(
        {
          jobId: result.jobId,
          deduped: result.deduped,
          originalPostId: post.id,
          originalStatus: post.status,
        },
        post.status === "ambiguous"
          ? "Queued a new post. The first one's outcome is still unknown, so this may end up as a second post."
          : "Queued a new post. The failed one stays on the record.",
      ),
    );
  } catch (error) {
    console.error("[admin/hub/retry] POST error:", error instanceof Error ? error.message : error);
    return res.status(502).json(errorResponse("retry_failed", "Couldn't reach the poster. Nothing was sent. Try again."));
  }
}
