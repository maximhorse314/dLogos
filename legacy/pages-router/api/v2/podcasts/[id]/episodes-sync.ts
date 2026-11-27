// DEPRECATED (architecture v2, 2026-10-12): the catalog syncs through lib/episodes/feedSync; no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { isDLogosEmail } from "@/utils/utils";
import { syncPodcastEpisodes } from "@/lib/episodes/feedSync";
import { ApiResponse } from "@/types/api";

// Large back catalogs mean thousands of upserted rows — give the sync
// headroom beyond Vercel's default function timeout.
export const config = { maxDuration: 60 };

const QuerySchema = z.object({ id: z.string().uuid("Invalid podcast ID") });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabaseUser = await getBackendSupabaseUser(req);
  if (!supabaseUser?.email || !isDLogosEmail(supabaseUser.email)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(errorResponse("Invalid podcast ID"));
  }

  const supabase = createBackendServiceRoleClient();
  const { data: podcast, error } = await supabase
    .from("podcasts")
    .select("id, feed_url, episode_auto_process")
    .eq("id", queryResult.data.id)
    .single();
  if (error || !podcast) {
    return res.status(404).json(errorResponse("Podcast not found"));
  }
  if (!podcast.feed_url) {
    return res.status(400).json(errorResponse("Podcast has no feed_url"));
  }

  try {
    const result = await syncPodcastEpisodes(supabase, podcast);
    return res.status(200).json(successResponse(result));
  } catch (e) {
    console.error("[episodes-sync] failed for podcast", queryResult.data.id, e);
    return res.status(500).json(errorResponse("Episode sync failed"));
  }
}
