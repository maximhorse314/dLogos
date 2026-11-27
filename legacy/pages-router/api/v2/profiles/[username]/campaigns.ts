import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { listSpeakerCampaigns } from "@/services/campaigns";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { ProfileUsernameQuerySchema } from "@/schemas/profile";
import type { SpeakerCampaign } from "@/interfaces/campaign";
import { z } from "zod";

const QuerySchema = ProfileUsernameQuerySchema.extend({
  signature_id: z.string().uuid().optional(),
  anonymous_id: z.string().uuid().optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ campaigns: SpeakerCampaign[] }>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const { method } = req;
  const supabase = createBackendSupabaseClient(req);

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  try {
    const validationResult = QuerySchema.safeParse(req.query);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors
        .map((err) => err.message)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const { username, signature_id, anonymous_id } = validationResult.data;
    return sendServiceResult(res, await listSpeakerCampaigns(supabase, { username, signatureId: signature_id, anonymousId: anonymous_id }));
  } catch (error) {
    console.error("Error in speaker campaigns API:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
