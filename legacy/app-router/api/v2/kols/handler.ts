import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { KOLsListQuerySchema } from "@/schemas/kol";
import { kolPeriodDays, listKols, type KolListData } from "@/services/kols";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { withoutHiddenCounts } from "@/app/_shared/lib/hiddenNominations";
import type { KOL } from "@/interfaces/kol";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<KolListData>>
) {
  if (req.method !== "GET") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  // Apply public read API security
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate and parse query parameters
    const validationResult = KOLsListQuerySchema.safeParse(req.query);

    if (!validationResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid query parameters: ${validationResult.error.message}`)
      );
    }

    const { sort_by, limit, page, period_days } = validationResult.data;

    const result = await listKols(supabase, {
      sortBy: sort_by,
      limit,
      page,
      periodDays: period_days,
    });
    // A hidden nomination is in no public list and no count (docs/routes/browse-indexes.md).
    const data = result.body.success ? result.body.data : null;
    if (data) {
      const sortBy = sort_by ?? "votes_count";
      data.kols = await withoutHiddenCounts<KOL & { votes_count_period?: number }>(data.kols, "nominee", {
        fields: { votes: "votes_count", window: "votes_count_period", pairs: "podcasts_count" },
        windowDays: kolPeriodDays(sortBy, period_days) ?? null,
        dropEmpty: true,
        sortKey: sortBy === "popularity" ? undefined : sortBy,
      });
    }
    return sendServiceResult(res, result);
  } catch (error) {
    console.error("Unexpected error in KOLs API:", error);
    return res.status(500).json(
      errorResponse("Internal server error")
    );
  }
}
