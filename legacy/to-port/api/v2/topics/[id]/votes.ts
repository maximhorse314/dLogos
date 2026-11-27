import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { TopicIdSchema, TopicVotersQuerySchema } from "@/schemas/topic";
import { TopicVote } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { isDLogosEmail } from "@/utils/utils";
import { z } from "zod";
import { addTopicVote, removeTopicVote } from "@/services/topics";
import { sendServiceResult } from "@/lib/api/serviceResult";

// Optional ?voterId for admins to delete someone else's vote.
const DeleteVoteQuerySchema = z.object({
  voterId: z.string().uuid().optional(),
});

async function checkIsAdmin(req: NextApiRequest): Promise<boolean> {
  const supabaseUser = await getBackendSupabaseUser(req);
  return Boolean(supabaseUser?.email && isDLogosEmail(supabaseUser.email));
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ vote: TopicVote } | { voters: any[]; total_count: number } | null>>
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

    return handleGetVoters(req, res, topicId);
  }

  if (method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleCreateVote(req, res, topicId);
  }

  if (method === "DELETE") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });

    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleDeleteVote(req, res, topicId);
  }

  return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
}

/**
 * GET /api/v2/topics/[id]/votes - Get voters for a topic
 */
async function handleGetVoters(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ voters: any[]; total_count: number }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Validate query parameters
    const validation = TopicVotersQuerySchema.safeParse(req.query);
    const limit = validation.success ? validation.data.limit : 5;

    // Check if topic exists
    const { data: topic, error: topicError } = await supabase
      .from("topics")
      .select("id")
      .eq("id", topicId)
      .single();

    if (topicError || !topic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    // Get voters using RPC function
    const { data: voters, error: votersError } = await supabase.rpc("get_topic_voters", {
      p_topic_id: topicId,
      p_limit: limit,
    });

    if (votersError) {
      console.error("Error fetching voters:", votersError);
      return res.status(500).json(errorResponse("voters_fetch_failed", "Couldn't load who voted — please try again."));
    }

    // Get total vote count
    const { count: totalCount } = await supabase
      .from("topic_votes")
      .select("id", { count: "exact", head: true })
      .eq("topic_id", topicId);

    return res.status(200).json(
      successResponse({
        voters: voters || [],
        total_count: totalCount || 0,
      })
    );
  } catch (error) {
    console.error("Error in handleGetVoters:", error);
    return res.status(500).json(errorResponse("internal_error"));
  }
}

/**
 * POST /api/v2/topics/[id]/votes - Upvote a topic
 */
async function handleCreateVote(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ vote: TopicVote }>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Get authenticated user's profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    const result = await addTopicVote(
      { client: supabase, serviceClient: createBackendServiceRoleClient() },
      { topicId, voterId: userProfileId }
    );
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Error in handleCreateVote:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "You need to sign in to do that."));
    }

    return res.status(500).json(errorResponse("internal_error"));
  }
}

/**
 * DELETE /api/v2/topics/[id]/votes - Remove vote from a topic
 */
async function handleDeleteVote(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<null>>,
  topicId: string
) {
  try {
    const supabase = createBackendSupabaseClient(req);

    // Get authenticated user's profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    // Admins can delete any vote via ?voterId=<uuid>. Without it, users can
    // only remove their own vote.
    const queryResult = DeleteVoteQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res
        .status(400)
        .json(errorResponse(`Invalid parameters: ${queryResult.error.issues.map((i) => i.message).join(", ")}`));
    }

    let targetVoterId = userProfileId;
    if (queryResult.data.voterId && queryResult.data.voterId !== userProfileId) {
      // Caller is targeting someone else's vote — must be an admin.
      const isAdmin = await checkIsAdmin(req);
      if (!isAdmin) {
        return res
          .status(403)
          .json(errorResponse("You can only delete your own vote"));
      }
      targetVoterId = queryResult.data.voterId;
    }

    const result = await removeTopicVote(
      { client: supabase, serviceClient: createBackendServiceRoleClient() },
      { topicId, voterId: targetVoterId }
    );
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Error in handleDeleteVote:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "You need to sign in to do that."));
    }

    return res.status(500).json(errorResponse("internal_error"));
  }
}
