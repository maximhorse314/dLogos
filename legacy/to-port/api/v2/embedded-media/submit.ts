import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { SubmitPodcastEmbeddedMediaSchema } from "@/schemas/podcast";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { submitEmbeddedMedia } from "@/services/embeddedMedia";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { getAllAuthUserProfileId } from "@/utils/authServer";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const validationResult = SubmitPodcastEmbeddedMediaSchema.safeParse(req.body);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors
        .map((err) => `${err.path.join(".")}: ${err.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const adminSupabase = createBackendServiceRoleClient();

    let creatorId: string | null = null;
    try {
      creatorId = await getAllAuthUserProfileId(req, adminSupabase);
    } catch {
      // Profile not found — proceed without creator_id
    }

    return sendServiceResult(res, await submitEmbeddedMedia(adminSupabase, { input: validationResult.data, creatorId }));
  } catch (error) {
    console.error("Error in embedded-media submit handler:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
