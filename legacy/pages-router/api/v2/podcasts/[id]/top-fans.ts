import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { z } from "zod";
import type { TopFan } from "@/lib/load-podcast-detail";

// ============================================================================
// Podcast Top Fans API
// GET: the podcast-wide "Featured Fans" leaderboard — the same aggregate
// get_podcast_page_bundle's "top_fans" key computes (grouped over ALL of this
// podcast's nomination_signatures by signer_id, NOT sampled from any one
// nominee's capped signature preview — see the migration comment on
// supabase/migrations/20260905035905_get_podcast_page_bundle.sql for why that
// would undercount). This is the standalone counterpart to that SSR-only
// bundle: it exists so `podcastPageKeys.topFans` can be invalidated (a
// nomination vote changes the leaderboard) and have something to actually
// refetch, since the bundle itself only runs during getServerSideProps.
//
// Service-role, matching the bundle's SECURITY DEFINER: this leaderboard is
// grouped over every signature regardless of `is_public` (mirrors the
// migration — a fan leaderboard, not a per-vote disclosure; `signer_id IS NOT
// NULL` excludes anonymous signatures, which have no identity to show).
// ============================================================================

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<TopFan[]>>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${queryResult.error.issues.map((issue) => issue.message).join(", ")}`)
    );
  }
  const { id: podcastId, limit } = queryResult.data;

  const supabase = createBackendServiceRoleClient();

  try {
    const { data: rows, error } = await supabase
      .from("nomination_signatures")
      .select("signer_id")
      .eq("podcast_id", podcastId)
      .not("signer_id", "is", null);

    if (error) {
      console.error("[podcast-top-fans] Query error:", error);
      return res.status(500).json(errorResponse("Failed to fetch top fans"));
    }

    const pointsBySigner = new Map<string, number>();
    for (const row of rows ?? []) {
      const signerId = row.signer_id as string | null;
      if (!signerId) continue;
      pointsBySigner.set(signerId, (pointsBySigner.get(signerId) ?? 0) + 1);
    }

    const topIds = Array.from(pointsBySigner.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([signerId]) => signerId);

    if (topIds.length === 0) {
      return res.status(200).json(successResponse([]));
    }

    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, x_handle, image_url")
      .in("id", topIds);

    if (profilesError) {
      console.error("[podcast-top-fans] Profiles query error:", profilesError);
      return res.status(500).json(errorResponse("Failed to fetch top fans"));
    }

    const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
    const fans: TopFan[] = topIds
      .filter((id) => profileById.has(id))
      .map((id) => {
        const p = profileById.get(id)!;
        return {
          signer_id: id,
          points: pointsBySigner.get(id) ?? 0,
          x_handle: p.x_handle ?? null,
          first_name: p.first_name ?? null,
          last_name: p.last_name ?? null,
          image_url: p.image_url ?? null,
        };
      });

    return res.status(200).json(successResponse(fans));
  } catch (error) {
    console.error("[podcast-top-fans] Error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
