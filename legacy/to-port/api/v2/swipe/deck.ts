import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { loadSwipeDeck } from "@/prototypes/swipe/server/loadSwipeDeck";
import type { SwipeDeckData, SwipeScope } from "@/prototypes/swipe/components/types";

const QuerySchema = z.object({
  podcast: z.string().uuid().optional(),
  nominee: z.string().uuid().optional(),
});

/**
 * GET /api/v2/swipe/deck: the Swipe deck, for the compact embed (`SwipeMini`) on pages that do not load it
 * themselves. Public nominations and their counts, nothing about the caller, so it caches at the edge.
 *
 * Unscoped it is the whole site (the same read /swipe does at build time). `?podcast=` scopes it to one show
 * (a podcast page), `?nominee=` to one person (a speaker page); a thin scoped deck is topped up with new pairings.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<SwipeDeckData>>) {
  const securityCheck = await withPublicReadApi(req, res, { allowedMethods: ["GET", "OPTIONS"] });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_scope", "That list of nominations can't be loaded."));
  }
  const scope: SwipeScope = {
    podcastId: parsed.data.podcast,
    nomineeProfileId: parsed.data.nominee,
  };

  try {
    const data = await loadSwipeDeck(scope);
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(successResponse(data));
  } catch (error) {
    console.error("[swipe/deck] load failed:", error);
    return res.status(500).json(errorResponse("swipe_deck_unavailable", "Couldn't load nominations right now. Try again in a moment."));
  }
}
