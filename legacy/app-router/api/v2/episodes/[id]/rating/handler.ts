import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { EpisodeIdQuerySchema, UpsertRatingSchema } from "@/schemas/episode";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  if (req.method === "GET") {
    // ?mine=1 → the signed-in caller's own rating (authed); else public summary.
    if (req.query.mine) {
      const securityCheck = await withApiSecurity(req, res, {
        allowedMethods: ["GET", "OPTIONS"],
        rateLimit: { maxRequests: 60, windowMs: 60000 },
      });
      if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
      return handleGetMine(req, res, episodeId);
    }
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 60, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
    return handleGet(req, res, episodeId);
  }

  if (req.method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
    return handleUpsert(req, res, episodeId);
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}

async function handleGet(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  try {
    const supabase = createBackendServiceRoleClient();
    const { data: rows, error } = await supabase
      .from("episode_ratings")
      .select("stars")
      .eq("episode_id", episodeId);
    if (error) return res.status(500).json(errorResponse("Failed to load ratings"));

    const count = rows?.length ?? 0;
    const average =
      count > 0
        ? Math.round((rows!.reduce((s, r) => s + r.stars, 0) / count) * 10) / 10
        : null;

    const { data: reviewRows } = await supabase
      .from("episode_ratings")
      .select(
        "id, stars, review, created_at, author:profiles(id, first_name, last_name, username, image_url)"
      )
      .eq("episode_id", episodeId)
      .not("review", "is", null)
      .order("created_at", { ascending: false })
      .limit(20);

    const reviews = (reviewRows ?? []).map((row: any) => {
      const author = Array.isArray(row.author) ? row.author[0] : row.author;
      const name = author
        ? [author.first_name, author.last_name].filter(Boolean).join(" ").trim() || null
        : null;
      return {
        id: row.id,
        stars: row.stars,
        review: row.review,
        created_at: row.created_at,
        author: {
          id: author?.id ?? "",
          name,
          username: author?.username ?? null,
          image_url: author?.image_url ?? null,
        },
      };
    });

    return res.status(200).json(successResponse({ average, count, reviews }));
  } catch (error) {
    console.error("[episode rating] GET error for episode", episodeId, error);
    return res.status(500).json(errorResponse("Internal Server Error"));
  }
}

async function handleGetMine(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  try {
    const supabase = createBackendServiceRoleClient();
    const profileId = await getAllAuthUserProfileId(req, supabase);
    const { data, error } = await supabase
      .from("episode_ratings")
      .select("stars, review")
      .eq("episode_id", episodeId)
      .eq("profile_id", profileId)
      .maybeSingle();
    if (error) {
      console.error("[episode rating] mine lookup failed for episode", episodeId, error);
      return res.status(500).json(errorResponse("Failed to load your rating"));
    }
    return res.status(200).json(successResponse({ mine: data ?? null }));
  } catch (error) {
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("Unauthorized"));
    }
    console.error("[episode rating] mine GET error for episode", episodeId, error);
    return res.status(500).json(errorResponse("Internal Server Error"));
  }
}

async function handleUpsert(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  const bodyResult = UpsertRatingSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse("Invalid rating payload"));
  }

  try {
    const supabase = createBackendServiceRoleClient();
    const profileId = await getAllAuthUserProfileId(req, supabase);

    const { data, error } = await supabase
      .from("episode_ratings")
      .upsert(
        {
          episode_id: episodeId,
          profile_id: profileId,
          stars: bodyResult.data.stars,
          review: bodyResult.data.review || null,
        },
        { onConflict: "episode_id,profile_id" }
      )
      .select("id, stars, review")
      .single();

    if (error) {
      console.error("[episode rating] upsert failed for episode", episodeId, error);
      return res.status(500).json(errorResponse("Failed to save rating"));
    }

    return res.status(200).json(successResponse({ rating: data }));
  } catch (error) {
    console.error("[episode rating] POST error for episode", episodeId, error);

    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    }

    return res.status(500).json(errorResponse("Internal Server Error"));
  }
}
