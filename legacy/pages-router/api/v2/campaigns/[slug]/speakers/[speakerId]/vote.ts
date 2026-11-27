import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { voteCampaignSpeaker } from "@/services/campaigns";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";

const QuerySchema = z.object({
  slug: z.string().min(1, "Invalid campaign slug"),
  speakerId: z.string().uuid("Invalid speaker ID"),
});

const VoteSchema = z
  .object({
    signature_id: z.string().uuid("Invalid signature ID").optional(),
    anonymous_id: z.string().uuid("Invalid anonymous ID").optional(),
  })
  .refine((data) => data.signature_id || data.anonymous_id, {
    message: "Either signature_id or anonymous_id must be provided",
  });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Allow POST for voting and DELETE for unvoting
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  if (method !== "POST" && method !== "DELETE") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { slug, speakerId } = queryResult.data;

  const bodyResult = VoteSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
  }

  const { signature_id, anonymous_id } = bodyResult.data;

  try {
    const result = await voteCampaignSpeaker(supabase, {
      slug,
      speakerId,
      voter: { signatureId: signature_id, anonymousId: anonymous_id },
      remove: method === "DELETE",
    });
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Vote error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
