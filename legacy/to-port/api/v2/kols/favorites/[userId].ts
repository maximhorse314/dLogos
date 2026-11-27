import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getSpeakerFavorite, listSpeakerFavorites, type SpeakerFavoritesPage } from "@/services/speakerFavorites";
import { errorResponse } from "@/utils/apiHelpers";
import { KOLFavorite } from "@/interfaces/petition";
import { GetKOLFavoritesQuerySchema } from "@/schemas/kol";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { sendServiceResult } from "@/lib/api/serviceResult";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<KOLFavorite | SpeakerFavoritesPage>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  const supabase = createBackendSupabaseClient(req);

  const validationResult = GetKOLFavoritesQuerySchema.safeParse(req.query);

  if (!validationResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${validationResult.error.issues.map(issue => issue.message).join(", ")}`)
    );
  }

  const { userId, identifier, x_handle: rawXHandle, page = 1, limit = 10 } = validationResult.data;
  // speaker_favorites + profiles store @-prefixed lowercase handles.
  const x_handle = rawXHandle ? formatTwitterHandle(rawXHandle) : undefined;
  // Slug-or-handle single-favorite lookup (X-less speakers only have a slug).
  const targetIdentifier = identifier || x_handle;

  try {
    const result = targetIdentifier
      ? await getSpeakerFavorite(supabase, { profileId: userId, identifier: targetIdentifier })
      : await listSpeakerFavorites(supabase, { profileId: userId, page, limit });
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Unexpected error:", error);
    return res.status(500).json(
      errorResponse("Internal server error")
    );
  }
}
