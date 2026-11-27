import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { ReportEpisodeCommentSchema } from "@/schemas/episode";
import { runInBackground } from "@/services/opsRunner/runInBackground";

const QuerySchema = z.object({ commentId: z.string().uuid() });

// Same incoming-webhook flow the feedback/suggestion routes use (already
// provisioned on Vercel) — the webhook is channel-bound, so no channel here.
async function postToModerationSlack(text: string): Promise<void> {
  const webhookUrl =
    process.env.SLACK_FEEDBACK_WEBHOOK || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;
  if (!webhookUrl) {
    console.warn("[comment report] Slack feedback webhook not configured; skipping ping");
    return;
  }
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
  } catch (err) {
    console.error("[comment report] Slack webhook post failed:", err);
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const q = QuerySchema.safeParse(req.query);
  if (!q.success) {
    return res.status(400).json(errorResponse("invalid_comment_id", "Invalid comment ID."));
  }
  const body = ReportEpisodeCommentSchema.safeParse(req.body ?? {});
  if (!body.success) {
    return res
      .status(400)
      .json(errorResponse("invalid_reason", "Reason is too long (max 500 characters)."));
  }

  try {
    const supabase = createBackendServiceRoleClient();
    const reporterId = await getAllAuthUserProfileId(req, supabase);

    const { data: comment } = await supabase
      .from("episode_comments")
      .select(
        "id, content, author:profiles!episode_comments_profile_id_fkey(id, username, first_name, last_name), episode:episodes(slug, title, podcast:podcasts(slug, name))"
      )
      .eq("id", q.data.commentId)
      .single();
    if (!comment) {
      return res.status(404).json(errorResponse("not_found", "That comment no longer exists."));
    }

    const { error: insErr } = await supabase.from("episode_comment_reports").insert({
      comment_id: q.data.commentId,
      reporter_profile_id: reporterId,
      reason: body.data.reason ?? null,
    });
    // 23505 = already reported by this user — treat as success (idempotent, no info leak).
    if (insErr && insErr.code !== "23505") {
      console.error("[comment report] insert failed", q.data.commentId, insErr);
      return res
        .status(500)
        .json(errorResponse("report_failed", "Couldn't submit the report — please try again."));
    }

    // Slack ping only on a fresh insert; after the response, kept alive by waitUntil (never throws).
    if (!insErr) {
      const author = Array.isArray(comment.author) ? comment.author[0] : comment.author;
      const episode: any = Array.isArray(comment.episode) ? comment.episode[0] : comment.episode;
      const podcast = Array.isArray(episode?.podcast) ? episode.podcast[0] : episode?.podcast;
      const url = `https://dlogos.xyz/podcasts/${podcast?.slug}/episodes/${episode?.slug}#discussion`;
      runInBackground(postToModerationSlack(
          "🚩 Episode comment reported\n" +
          `Episode: ${episode?.title ?? "?"} (${url})\n` +
          `Author: ${[author?.first_name, author?.last_name].filter(Boolean).join(" ") || author?.username || author?.id}\n` +
          `Comment: "${(comment.content ?? "").slice(0, 300)}"\n` +
          `Reason: ${body.data.reason ?? "(none given)"}\n` +
          `Comment ID: ${comment.id}`
      ));
    }

    return res
      .status(200)
      .json(successResponse({ reported: true }, "Thanks — our team will review this comment."));
  } catch (error) {
    console.error("[comment report] POST error", q.data.commentId, error);
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Sign in to report a comment."));
    }
    return res
      .status(500)
      .json(errorResponse("report_failed", "Couldn't submit the report — please try again."));
  }
}
