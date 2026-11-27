import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { loadSpinScopeForPodcast, loadSpinScopeForSpeaker } from "@/services/spin/scope";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";

const QuerySchema = z.union([
  z.object({ podcast: z.string().uuid(), speaker: z.undefined().optional() }),
  z.object({ speaker: z.string().uuid(), podcast: z.undefined().optional() }),
]);

/**
 * GET /api/v2/spin/scope: a page's own Spin. `?podcast=<id>` locks the show and spins guests (a podcast page);
 * `?speaker=<profile id>` locks the person and spins shows (a speaker page). Public nominations and their counts,
 * nothing about the caller, so it caches at the edge like the Swipe deck.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse<SpinScopeData>>) {
  const securityCheck = await withPublicReadApi(req, res, { allowedMethods: ["GET", "OPTIONS"] });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_scope", "Spin needs a show or a person to hold."));
  }

  try {
    const data = parsed.data.podcast
      ? await loadSpinScopeForPodcast(parsed.data.podcast)
      : await loadSpinScopeForSpeaker(parsed.data.speaker as string);
    if (!data) {
      return res.status(404).json(errorResponse("scope_not_found", "Couldn't find that show or person."));
    }
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(successResponse(data));
  } catch (error) {
    console.error("[spin/scope] load failed:", error);
    return res.status(500).json(errorResponse("spin_scope_unavailable", "Couldn't load Spin right now. Try again in a moment."));
  }
}
