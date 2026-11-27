import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { addSpeakerFavorite, profileExists, removeSpeakerFavorite } from "@/services/speakerFavorites";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { CreateKOLFavoriteSchema, DeleteKOLFavoriteSchema } from "@/schemas/kol";
import { KOLFavorite } from "@/interfaces/petition";
import { sendServiceResult } from "@/lib/api/serviceResult";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<KOLFavorite>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // Allow 30 requests per minute
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json(
      errorResponse(`Method ${req.method} Not Allowed`)
    );
  }

  try {
    const userProfileId = await getAllAuthUserProfileId(req, supabase);

    if (!(await profileExists(supabase, userProfileId))) {
      return res.status(404).json(
        errorResponse("User profile not found")
      );
    }

    if (req.method === "POST") {
      const bodyValidation = CreateKOLFavoriteSchema.safeParse(req.body);
      if (!bodyValidation.success) {
        return res.status(400).json(
          errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
        );
      }
      const { identifier, x_handle: rawHandle, comment } = bodyValidation.data;
      return sendServiceResult(res, await addSpeakerFavorite(supabase, { profileId: userProfileId, identifier: identifier || rawHandle || "", comment }));
    }

    const bodyValidation = DeleteKOLFavoriteSchema.safeParse(req.body);
    if (!bodyValidation.success) {
      return res.status(400).json(
        errorResponse(`Invalid request body: ${bodyValidation.error.issues.map(issue => issue.message).join(", ")}`)
      );
    }
    const { identifier, x_handle: rawHandle } = bodyValidation.data;
    return sendServiceResult(res, await removeSpeakerFavorite(supabase, { profileId: userProfileId, identifier: identifier || rawHandle || "" }));
  } catch (error) {
    console.error("Error handling KOL favorite:", error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(
        errorResponse("unauthorized", "Please sign in to continue.")
      );
    }

    console.error("[kols/favorites/index] internal error", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
