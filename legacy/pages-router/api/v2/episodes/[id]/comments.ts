// RETIRED (architecture v2, 2026-10-14): the GET of `/api/v2/episodes/[id]/comments`, unserved.
// Only the retired Pages episode page called it (`hooks/useEpisodeComments.ts`); the App Router page
// reads the discussion directly (`app/_shared/sections/episode/reads.ts`). The POST stays served
// at `app/api/v2/episodes/[id]/comments/handler.ts`. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { EpisodeIdQuerySchema } from "@/schemas/episode";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  return handleGet(req, res, idValidation.data.id);
}

function mapCommentRow(
  row: any,
  likes: { count: number; mine: boolean },
  authorRating: number | null
) {
  const author = Array.isArray(row.author) ? row.author[0] : row.author;
  const name = author
    ? [author.first_name, author.last_name].filter(Boolean).join(" ").trim() || null
    : null;
  return {
    id: row.id,
    content: row.content,
    timestamp_ms: row.timestamp_ms ?? null,
    parent_comment_id: row.parent_comment_id ?? null,
    created_at: row.created_at,
    likes_count: likes.count,
    liked_by_me: likes.mine,
    author: {
      id: author?.id ?? "",
      name,
      username: author?.username ?? null,
      image_url: author?.image_url ?? null,
      /** The commenter's star rating of THIS episode (prototype parity). */
      rating: authorRating,
    },
  };
}

async function handleGet(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  const supabase = createBackendServiceRoleClient();
  const { data, error } = await supabase
    .from("episode_comments")
    .select(
      "id, content, timestamp_ms, parent_comment_id, created_at, author:profiles!episode_comments_profile_id_fkey(id, first_name, last_name, username, image_url)"
    )
    .eq("episode_id", episodeId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("[episode comments] select failed for episode", episodeId, error);
    return res.status(500).json(errorResponse("Failed to load comments"));
  }
  const rows = data ?? [];

  // Viewer (auth-optional on this public read — anonymous → null).
  let viewerId: string | null = null;
  try {
    viewerId = await getAllAuthUserProfileId(req, supabase);
  } catch {
    viewerId = null;
  }

  // Likes + the commenters' own ratings of this episode, in parallel.
  const commentIds = rows.map((r: any) => r.id);
  const authorIds = Array.from(
    new Set(
      rows
        .map((r: any) => (Array.isArray(r.author) ? r.author[0] : r.author)?.id)
        .filter(Boolean)
    )
  );
  const [likesResult, ratingsResult] = await Promise.all([
    commentIds.length
      ? supabase
          .from("episode_comment_likes")
          .select("comment_id, profile_id")
          .in("comment_id", commentIds)
      : Promise.resolve({ data: [], error: null } as any),
    authorIds.length
      ? supabase
          .from("episode_ratings")
          .select("profile_id, stars")
          .eq("episode_id", episodeId)
          .in("profile_id", authorIds)
      : Promise.resolve({ data: [], error: null } as any),
  ]);
  // Likes table may not exist on pre-migration DB instances — degrade to zero.
  const likeRows: any[] = likesResult.error ? [] : likesResult.data ?? [];
  const ratingRows: any[] = ratingsResult.error ? [] : ratingsResult.data ?? [];

  const likesByComment = new Map<string, { count: number; mine: boolean }>();
  for (const l of likeRows) {
    const entry = likesByComment.get(l.comment_id) ?? { count: 0, mine: false };
    entry.count += 1;
    if (viewerId && l.profile_id === viewerId) entry.mine = true;
    likesByComment.set(l.comment_id, entry);
  }
  const ratingByAuthor = new Map<string, number>(
    ratingRows.map((r) => [r.profile_id, r.stars])
  );

  const comments = rows.map((row: any) => {
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    return mapCommentRow(
      row,
      likesByComment.get(row.id) ?? { count: 0, mine: false },
      author?.id ? ratingByAuthor.get(author.id) ?? null : null
    );
  });
  return res.status(200).json(successResponse({ comments }));
}
