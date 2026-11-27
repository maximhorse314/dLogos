import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { EpisodeIdQuerySchema, CreateEpisodeCommentSchema } from "@/schemas/episode";
import { runInBackground } from "@/services/opsRunner/runInBackground";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  if (req.method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
    return handlePost(req, res, episodeId);
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}

/**
 * Best-effort in-app notification to the parent comment's author when someone
 * replies. Skips self-replies and authors with no linked Supabase auth user
 * (wallet-only / anonymous). Any failure is thrown to the caller, which logs
 * it — it must never affect the comment POST.
 */
async function notifyParentAuthor(
  supabase: ReturnType<typeof createBackendServiceRoleClient>,
  args: { episodeId: string; parentCommentId: string; replierProfileId: string }
) {
  const [{ data: parent }, { data: episode }, { data: replier }] = await Promise.all([
    supabase
      .from("episode_comments")
      .select("profile_id, content, author:profiles!episode_comments_profile_id_fkey(supabase_user_id)")
      .eq("id", args.parentCommentId)
      .single(),
    supabase
      .from("episodes")
      .select("slug, title, podcast:podcasts(slug)")
      .eq("id", args.episodeId)
      .single(),
    supabase
      .from("profiles")
      .select("first_name, last_name, username")
      .eq("id", args.replierProfileId)
      .single(),
  ]);
  const author = Array.isArray(parent?.author) ? parent?.author[0] : parent?.author;
  const recipientAuthId = author?.supabase_user_id ?? null;
  // Self-replies and wallet-only/anon authors get no in-app notification.
  if (!parent || !episode || !recipientAuthId || parent.profile_id === args.replierProfileId) return;
  const podcast = Array.isArray(episode.podcast) ? episode.podcast[0] : episode.podcast;
  const replierName =
    [replier?.first_name, replier?.last_name].filter(Boolean).join(" ").trim() ||
    replier?.username || null;
  await supabase.from("notifications").insert({
    type: "EPISODE_COMMENT_REPLY",
    severity: "LOW",
    message: null,
    metadata: {
      podcast_slug: podcast?.slug ?? "",
      episode_slug: episode.slug,
      episode_title: episode.title,
      replier_name: replierName,
      comment_excerpt: (parent.content ?? "").slice(0, 80),
    },
    from: null,
    to: recipientAuthId,
  });
}

async function handlePost(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  const bodyResult = CreateEpisodeCommentSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse("Invalid comment payload"));
  }
  const { content, timestamp_ms, parent_comment_id } = bodyResult.data;

  try {
    const supabase = createBackendServiceRoleClient();
    const profileId = await getAllAuthUserProfileId(req, supabase);

    // Single-level threads: a parent must belong to this episode and must
    // itself be a top-level comment.
    if (parent_comment_id) {
      const { data: parent } = await supabase
        .from("episode_comments")
        .select("id, episode_id, parent_comment_id")
        .eq("id", parent_comment_id)
        .single();
      if (!parent || parent.episode_id !== episodeId || parent.parent_comment_id) {
        return res.status(400).json(errorResponse("Invalid parent comment"));
      }
    }

    const { data, error } = await supabase
      .from("episode_comments")
      .insert({
        episode_id: episodeId,
        profile_id: profileId,
        content,
        timestamp_ms: timestamp_ms ?? null,
        parent_comment_id: parent_comment_id ?? null,
      })
      .select("id, content, timestamp_ms, parent_comment_id, created_at")
      .single();
    if (error) {
      console.error("[episode comments] insert failed for episode", episodeId, error);
      return res.status(500).json(errorResponse("Failed to post comment"));
    }

    // Best-effort: notify the parent author of a reply after the response (waitUntil keeps the
    // function alive for it). Never blocks or fails the comment POST; an error is logged.
    if (parent_comment_id) {
      runInBackground(
        notifyParentAuthor(supabase, {
          episodeId,
          parentCommentId: parent_comment_id,
          replierProfileId: profileId,
        }).catch((e) => console.error("[episode comments] reply notification failed", e))
      );
    }

    return res.status(201).json(successResponse({ comment: data }));
  } catch (error) {
    console.error("[episode comments] POST error for episode", episodeId, error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }

    return res.status(500).json(errorResponse("Internal Server Error"));
  }
}
