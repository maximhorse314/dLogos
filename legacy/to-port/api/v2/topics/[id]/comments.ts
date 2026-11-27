import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { TopicIdSchema, TopicCommentsQuerySchema, CreateTopicCommentSchema } from "@/schemas/topic";
import { TopicComment } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";

// DELETE accepts the commentId via the query string since this is a collection
// endpoint — callers pass `/api/v2/topics/:id/comments?commentId=<uuid>`.
const DeleteCommentQuerySchema = z.object({
  commentId: z.string().uuid("Invalid comment ID"),
});

async function checkIsAdmin(req: NextApiRequest): Promise<boolean> {
  const supabaseUser = await getBackendSupabaseUser(req);
  return Boolean(supabaseUser?.email && isDLogosEmail(supabaseUser.email));
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ comments: TopicComment[]; pagination: any } | { comment: TopicComment }>>
) {
  const { method } = req;

  // Validate topic ID
  const idValidation = TopicIdSchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(
      errorResponse(`Invalid topic ID: ${idValidation.error.issues.map(i => i.message).join(", ")}`)
    );
  }

  const { id: topicId } = idValidation.data;

  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 60, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleGetComments(req, res, topicId);
  }

  if (method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleCreateComment(req, res, topicId);
  }

  if (method === "DELETE") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleDeleteComment(req, res, topicId);
  }

  return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
}

/**
 * GET /api/v2/topics/[id]/comments - Get comments thread for a topic
 */
async function handleGetComments(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ comments: TopicComment[]; pagination: any }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Validate query parameters
    const validation = TopicCommentsQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return res.status(400).json(
        errorResponse(`Invalid query parameters: ${validation.error.issues.map(i => i.message).join(", ")}`)
      );
    }

    const { page, limit } = validation.data;
    const offset = (page - 1) * limit;

    // Check if topic exists
    const { data: topic, error: topicError } = await supabase
      .from("topics")
      .select("id")
      .eq("id", topicId)
      .single();

    if (topicError || !topic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    // Get comments using RPC function
    const { data: comments, error: commentsError } = await supabase.rpc("get_topic_comments_thread", {
      p_topic_id: topicId,
      p_limit: limit,
      p_offset: offset,
    });

    if (commentsError) {
      console.error("Error fetching comments:", commentsError);
      return res.status(500).json(errorResponse("fetch_comments_failed", "Failed to fetch comments. Please try again."));
    }

    // Get total count of top-level comments
    const { count: totalCount } = await supabase
      .from("topic_comments")
      .select("id", { count: "exact", head: true })
      .eq("topic_id", topicId)
      .is("parent_id", null);

    return res.status(200).json(
      successResponse({
        comments: comments || [],
        pagination: {
          page,
          limit,
          total_count: totalCount || 0,
          total_pages: Math.ceil((totalCount || 0) / limit),
        },
      })
    );
  } catch (error) {
    console.error("Error in handleGetComments:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * POST /api/v2/topics/[id]/comments - Create a comment or reply
 */
async function handleCreateComment(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ comment: TopicComment }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Get authenticated user's profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    // Check if topic exists
    const { data: topic, error: topicError } = await supabase
      .from("topics")
      .select("id")
      .eq("id", topicId)
      .single();

    if (topicError || !topic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    // Validate request body
    const validation = CreateTopicCommentSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json(
        errorResponse(`Invalid request body: ${validation.error.issues.map(i => i.message).join(", ")}`)
      );
    }

    const { content, parent_id } = validation.data;

    // If parent_id is provided, validate it
    if (parent_id) {
      const { data: parentComment, error: parentError } = await supabase
        .from("topic_comments")
        .select("id, parent_id, topic_id")
        .eq("id", parent_id)
        .single();

      if (parentError || !parentComment) {
        return res.status(404).json(errorResponse("Parent comment not found"));
      }

      // Check that parent belongs to the same topic
      if (parentComment.topic_id !== topicId) {
        return res.status(400).json(errorResponse("Parent comment does not belong to this topic"));
      }

      // Check that parent is a top-level comment (single-level threading)
      if (parentComment.parent_id !== null) {
        return res.status(400).json(errorResponse("Replies to replies are not allowed (single-level threading only)"));
      }
    }

    // Create the comment
    const { data: newComment, error: createError } = await supabase
      .from("topic_comments")
      .insert({
        topic_id: topicId,
        parent_id: parent_id || null,
        author_id: userProfileId,
        content,
      })
      .select(`
        id,
        topic_id,
        parent_id,
        author_id,
        content,
        created_at,
        updated_at
      `)
      .single();

    if (createError) {
      console.error("Error creating comment:", createError);
      return res.status(500).json(errorResponse("create_comment_failed", "Failed to create comment. Please try again."));
    }

    // Get author profile for response
    const { data: authorProfile } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, x_handle, image_url, username")
      .eq("id", userProfileId)
      .single();

    return res.status(201).json(
      successResponse({
        comment: {
          ...newComment,
          author: authorProfile || undefined,
          replies: [],
        },
      })
    );
  } catch (error) {
    console.error("Error in handleCreateComment:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "You need to sign in to do that."));
    }

    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * DELETE /api/v2/topics/[id]/comments?commentId=<uuid>
 * - Author can delete their own comment.
 * - Admins (@dlogos.xyz) can delete any comment.
 * - Deleting a top-level comment also removes its replies.
 */
async function handleDeleteComment(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  topicId: string
) {
  const queryResult = DeleteCommentQuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.issues.map((i) => i.message).join(", ")}`));
  }

  const { commentId } = queryResult.data;

  try {
    const supabase = createBackendSupabaseClient(req);
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    // Load the comment so we can authorize deletion
    const { data: comment, error: commentError } = await supabase
      .from("topic_comments")
      .select("id, author_id, topic_id, parent_id")
      .eq("id", commentId)
      .eq("topic_id", topicId)
      .single();

    if (commentError || !comment) {
      return res.status(404).json(errorResponse("Comment not found"));
    }

    // Admin check — @dlogos.xyz addresses get universal moderation rights.
    const isAdmin = await checkIsAdmin(req);

    if (!isAdmin && comment.author_id !== userProfileId) {
      return res.status(403).json(errorResponse("You can only delete your own comments"));
    }

    // Use service-role client to bypass RLS for the delete (and any cascades).
    const serviceClient = createBackendServiceRoleClient();

    // If this is a top-level comment, remove its replies first. Otherwise the
    // delete will fail if FK constraints aren't set to cascade.
    if (comment.parent_id === null) {
      await serviceClient
        .from("topic_comments")
        .delete()
        .eq("parent_id", commentId);
    }

    const { error: deleteError } = await serviceClient
      .from("topic_comments")
      .delete()
      .eq("id", commentId);

    if (deleteError) {
      console.error("Error deleting topic comment:", deleteError);
      return res
        .status(500)
        .json(errorResponse("delete_comment_failed", "Failed to delete comment. Please try again."));
    }

    return res.status(200).json(successResponse({ id: commentId, deleted: true }));
  } catch (error) {
    console.error("Topic comment DELETE error:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "You need to sign in to do that."));
    }

    return res
      .status(500)
      .json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}

