import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { EpisodeIdQuerySchema, SaveKindSchema } from "@/schemas/episode";

// GET    → current user's save state { watchlist: bool, favorite: bool }
// POST   → body { kind } adds a save
// DELETE → ?kind= removes a save
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  let profileId: string;
  try {
    profileId = await getAllAuthUserProfileId(req, supabase);
  } catch (error) {
    console.error("[episode saves] auth error for episode", episodeId, error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }

    return res.status(500).json(errorResponse("Internal Server Error"));
  }

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("episode_saves")
      .select("kind")
      .eq("episode_id", episodeId)
      .eq("profile_id", profileId);
    if (error) {
      console.error("[episode saves] select failed for episode", episodeId, error);
      return res.status(500).json(errorResponse("Failed to load saves"));
    }
    const kinds = new Set((data ?? []).map((r) => r.kind));
    return res.status(200).json(
      successResponse({ watchlist: kinds.has("watchlist"), favorite: kinds.has("favorite") })
    );
  }

  const kindResult = SaveKindSchema.safeParse(
    req.method === "POST" ? req.body?.kind : req.query.kind
  );
  if (!kindResult.success) {
    return res.status(400).json(errorResponse("kind must be watchlist or favorite"));
  }
  const kind = kindResult.data;

  if (req.method === "POST") {
    const { error } = await supabase
      .from("episode_saves")
      .upsert(
        { episode_id: episodeId, profile_id: profileId, kind },
        { onConflict: "profile_id,episode_id,kind", ignoreDuplicates: true }
      );
    if (error) {
      console.error("[episode saves] upsert failed for episode", episodeId, error);
      return res.status(500).json(errorResponse("Failed to save"));
    }
    return res.status(200).json(successResponse({ saved: true, kind }));
  }

  if (req.method === "DELETE") {
    const { error } = await supabase
      .from("episode_saves")
      .delete()
      .eq("episode_id", episodeId)
      .eq("profile_id", profileId)
      .eq("kind", kind);
    if (error) {
      console.error("[episode saves] delete failed for episode", episodeId, error);
      return res.status(500).json(errorResponse("Failed to remove save"));
    }
    return res.status(200).json(successResponse({ saved: false, kind }));
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}
