// DEPRECATED (architecture v2, 2026-10-12): shares go through useShare (share_v1 events); no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { CreateTopicShareSchema } from "@/schemas/topicShare";
import { TopicShare } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ share: TopicShare | null }>>
) {
  const { method } = req;

  if (method !== "POST") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  // Apply security for POST
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Get authenticated user's profile ID
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    // Validate request body
    const bodyValidation = CreateTopicShareSchema.safeParse(req.body);
    if (!bodyValidation.success) {
      return res.status(400).json(
        errorResponse(
          `Invalid request body: ${bodyValidation.error.issues.map((i) => i.message).join(", ")}`
        )
      );
    }

    const { topic_id, platform } = bodyValidation.data;

    // Check if topic exists
    const { data: topic, error: topicError } = await supabase
      .from("topics")
      .select("id")
      .eq("id", topic_id)
      .single();

    if (topicError || !topic) {
      return res.status(404).json(errorResponse("Topic not found"));
    }

    // Upsert the share (insert if not exists, do nothing if exists)
    // Using ON CONFLICT to handle deduplication
    const { data: share, error: shareError } = await supabase
      .from("topic_shares")
      .upsert(
        {
          topic_id,
          sharer_id: userProfileId,
          platform,
        },
        {
          onConflict: "topic_id,sharer_id,platform",
          ignoreDuplicates: true,
        }
      )
      .select(
        `
        id,
        topic_id,
        sharer_id,
        platform,
        created_at
      `
      )
      .single();

    if (shareError && !shareError.message.includes("duplicate")) {
      console.error("Error recording topic share:", shareError);
      return res.status(500).json(errorResponse("record_share_failed", "Couldn't record share. Please try again."));
    }

    // Return success even if it was a duplicate (idempotent)
    return res.status(201).json(
      successResponse({
        share: share || null,
      })
    );
  } catch (error) {
    console.error("Error in topic share handler:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }

    console.error("[topic-shares/index] internal error", error);
    return res.status(500).json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
