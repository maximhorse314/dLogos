import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

const QuerySchema = z.object({ commentId: z.string().uuid("Invalid comment ID") });

// POST → like the comment; DELETE → unlike. Idempotent both ways.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = QuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid comment ID"));
  }
  const commentId = idValidation.data.commentId;

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  let profileId: string;
  try {
    profileId = await getAllAuthUserProfileId(req, supabase);
  } catch (error) {
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("Unauthorized"));
    }
    console.error("[comment like] auth error", commentId, error);
    return res.status(500).json(errorResponse("Internal Server Error"));
  }

  if (req.method === "POST") {
    const { error } = await supabase
      .from("episode_comment_likes")
      .upsert(
        { comment_id: commentId, profile_id: profileId },
        { onConflict: "comment_id,profile_id", ignoreDuplicates: true }
      );
    if (error) {
      console.error("[comment like] upsert failed", commentId, error);
      return res.status(500).json(errorResponse("Failed to like comment"));
    }
    return res.status(200).json(successResponse({ liked: true }));
  }

  if (req.method === "DELETE") {
    const { error } = await supabase
      .from("episode_comment_likes")
      .delete()
      .eq("comment_id", commentId)
      .eq("profile_id", profileId);
    if (error) {
      console.error("[comment like] delete failed", commentId, error);
      return res.status(500).json(errorResponse("Failed to unlike comment"));
    }
    return res.status(200).json(successResponse({ liked: false }));
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}
