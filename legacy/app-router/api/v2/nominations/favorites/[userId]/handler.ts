import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { errorResponse } from "@/utils/apiHelpers";
import { NominationFavorite } from "@/interfaces/petition";
import { GetNominationFavoritesQuerySchema } from "@/schemas/nominationFavorite";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import {
  getNominationFavorite,
  listNominationFavorites,
  NominationFavoritesPage,
} from "@/services/nominationFavorites";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<NominationFavorite | NominationFavoritesPage>>
) {
  // Public read — profile pages show other users' favorites unauthenticated.
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  const validationResult = GetNominationFavoritesQuerySchema.safeParse(req.query);

  if (!validationResult.success) {
    return res.status(400).json(
      errorResponse(
        `Invalid parameters: ${validationResult.error.issues.map((issue) => issue.message).join(", ")}`
      )
    );
  }

  const { userId, podcast_id, identifier, page = 1, limit = 10 } = validationResult.data;

  // Single-favorite status check: a nomination is the (podcast, nominee)
  // pair, so both must be present.
  const result =
    podcast_id && identifier
      ? await getNominationFavorite(supabase, { profileId: userId, podcastId: podcast_id, identifier })
      : await listNominationFavorites(supabase, { profileId: userId, page, limit });

  return sendServiceResult(res, result);
}
