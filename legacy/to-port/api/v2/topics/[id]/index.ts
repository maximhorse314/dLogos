import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { TopicIdSchema, UpdateTopicSchema, TopicVotersQuerySchema } from "@/schemas/topic";
import { Topic } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";

async function checkIsAdmin(req: NextApiRequest): Promise<boolean> {
  const supabaseUser = await getBackendSupabaseUser(req);
  return Boolean(supabaseUser?.email && isDLogosEmail(supabaseUser.email));
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ topic: Topic } | { deleted: boolean }>>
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

    return handleGetTopic(req, res, topicId);
  }

  if (method === "PUT") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["PUT", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleUpdateTopic(req, res, topicId);
  }

  if (method === "DELETE") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleDeleteTopic(req, res, topicId);
  }

  return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
}

/**
 * GET /api/v2/topics/[id] - Get a single topic by ID
 */
async function handleGetTopic(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ topic: Topic }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Try to get user ID for has_voted calculation (optional)
    let userId: string | null = null;
    try {
      userId = await getAllAuthUserProfileId(req, supabase);
    } catch {
      // User not authenticated - that's fine for public read
    }

    // Call the RPC function to get topic with stats
    const { data: topics, error } = await supabase.rpc("get_topic_by_id", {
      p_topic_id: topicId,
      p_user_id: userId,
    });

    if (error) {
      console.error("Error fetching topic:", error);
      return res.status(500).json(errorResponse("fetch_topic_failed", "Failed to fetch topic. Please try again."));
    }

    if (!topics || topics.length === 0) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    const topic = topics[0];

    // Also get a few voters
    const votersValidation = TopicVotersQuerySchema.safeParse(req.query);
    const votersLimit = votersValidation.success ? votersValidation.data.limit : 5;

    const { data: voters } = await supabase.rpc("get_topic_voters", {
      p_topic_id: topicId,
      p_limit: votersLimit,
    });

    return res.status(200).json(
      successResponse({
        topic: {
          ...topic,
          voters: voters?.map((v: any) => v.voter) || [],
        },
      })
    );
  } catch (error) {
    console.error("Error in handleGetTopic:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * PUT /api/v2/topics/[id] - Update a topic
 */
async function handleUpdateTopic(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ topic: Topic }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Get authenticated user's profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    // Check if topic exists and belongs to user
    const { data: existingTopic, error: fetchError } = await supabase
      .from("topics")
      .select("id, creator_id")
      .eq("id", topicId)
      .single();

    if (fetchError || !existingTopic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    if (existingTopic.creator_id !== userProfileId) {
      return res.status(403).json(errorResponse("You can only update your own topics"));
    }

    // Validate request body
    const validation = UpdateTopicSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json(
        errorResponse(`Invalid request body: ${validation.error.issues.map(i => i.message).join(", ")}`)
      );
    }

    const updateData: Record<string, any> = {};
    if (validation.data.title !== undefined) updateData.title = validation.data.title;
    if (validation.data.description !== undefined) updateData.description = validation.data.description;

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json(errorResponse("No fields to update"));
    }

    // Use service role client for update (bypasses RLS)
    // Auth and ownership already verified above
    const serviceClient = createBackendServiceRoleClient();

    // Update the topic
    const { data: updatedTopic, error: updateError } = await serviceClient
      .from("topics")
      .update(updateData)
      .eq("id", topicId)
      .select(`
        id,
        type,
        title,
        description,
        nomination_id,
        podcast_id,
        speaker_x_handle,
        creator_id,
        created_at,
        updated_at
      `)
      .single();

    if (updateError) {
      console.error("Error updating topic:", updateError);
      return res.status(500).json(errorResponse("update_topic_failed", "Failed to update topic. Please try again."));
    }

    // Get stats for the topic
    const { data: topicStats } = await supabase.rpc("get_topic_by_id", {
      p_topic_id: topicId,
      p_user_id: userProfileId,
    });

    const stats = topicStats?.[0] || {};

    return res.status(200).json(
      successResponse({
        topic: {
          ...updatedTopic,
          votes_count: stats.votes_count || 0,
          comments_count: stats.comments_count || 0,
          has_voted: stats.has_voted || false,
          creator: stats.creator,
        },
      })
    );
  } catch (error) {
    console.error("Error in handleUpdateTopic:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "You need to sign in to do that."));
    }

    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * DELETE /api/v2/topics/[id] - Delete a topic
 */
async function handleDeleteTopic(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ deleted: boolean }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Get authenticated user's profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    // Check if topic exists and belongs to user
    const { data: existingTopic, error: fetchError } = await supabase
      .from("topics")
      .select("id, creator_id")
      .eq("id", topicId)
      .single();

    if (fetchError || !existingTopic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    // Admin check — @dlogos.xyz addresses get universal moderation rights.
    const isAdmin = await checkIsAdmin(req);

    if (!isAdmin && existingTopic.creator_id !== userProfileId) {
      return res.status(403).json(errorResponse("You can only delete your own topics"));
    }

    // Use service role client for delete (bypasses RLS)
    // Auth and ownership already verified above
    const serviceClient = createBackendServiceRoleClient();

    // Delete the topic (cascades to votes and comments)
    const { error: deleteError } = await serviceClient
      .from("topics")
      .delete()
      .eq("id", topicId);

    if (deleteError) {
      console.error("Error deleting topic:", deleteError);
      return res.status(500).json(errorResponse("delete_topic_failed", "Failed to delete topic. Please try again."));
    }

    return res.status(200).json(successResponse({ deleted: true }));
  } catch (error) {
    console.error("Error in handleDeleteTopic:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "You need to sign in to do that."));
    }

    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

