import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { buildPostHogQueryForVoteShareHero } from "@/components/admin/metrics/metricEvents";
import { queryPostHog } from "@/legacy/to-port/api/v2/metrics";

// BLD-2242 — the KPI dashboard's hero number: an aggregate vote-to-share
// ratio (Σshares / Σvotes) across the whole app in the selected window, plus
// the Total Nominations count for that same window. Both are cheap
// single-query aggregates (no by-page breakdown here — that's
// /api/v2/metrics/nominations).

// `duration=all` means no window (all time) — parsed manually (not zod)
// to match the clamp-and-default style already used in nominations.ts,
// rather than a throw-inside-transform that would need its own try/catch.
function parseDuration(raw: unknown): number | null {
  if (raw === "all") return null;
  const days = typeof raw === "string" ? Number(raw) : 7;
  return Number.isInteger(days) && days >= 1 && days <= 90 ? days : 7;
}

export interface VoteShareSummaryResponse {
  totalVotes: number;
  totalShares: number;
  /** shares / votes, rounded to 4 decimals. null when there are no votes to divide by. */
  ratio: number | null;
  nominationsTotal: number;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<VoteShareSummaryResponse>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  const duration = parseDuration(req.query.duration);

  try {
    const supabase = createBackendSupabaseClient(req);

    const [heroResult, nominationsCountResult] = await Promise.all([
      queryPostHog(buildPostHogQueryForVoteShareHero(duration), `vote_share_hero_${duration ?? "all"}`),
      supabase.rpc("get_nominations_total_count", { p_window_days: duration }),
    ]);

    const [totalVotesRaw, totalSharesRaw] = heroResult?.results?.[0] ?? [0, 0];
    const totalVotes = Number(totalVotesRaw) || 0;
    const totalShares = Number(totalSharesRaw) || 0;
    const ratio = totalVotes > 0 ? Math.round((totalShares / totalVotes) * 10000) / 10000 : null;

    if (nominationsCountResult.error) {
      throw nominationsCountResult.error;
    }
    const nominationsTotal = Number(nominationsCountResult.data) || 0;

    return res.status(200).json(
      successResponse({ totalVotes, totalShares, ratio, nominationsTotal })
    );
  } catch (error) {
    console.error("[ERROR] vote-share-summary failed:", error);
    return res.status(500).json(errorResponse("internal_error", "Couldn't load vote/share summary. Please try again."));
  }
}
