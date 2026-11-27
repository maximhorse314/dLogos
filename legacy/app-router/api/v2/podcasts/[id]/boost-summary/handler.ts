import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import {
  createBackendServiceRoleClient,
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { isUuid } from "@/utils/isUuid";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { getBoostSummary } from "@/services/boostSummary";
import { sendServiceResult } from "@/lib/api/serviceResult";

interface BoostSummaryResponse {
  boost_count: number;
  total_amount_cents: number;
  /** Current user's cumulative paid boost on this (podcast, handle). 0 when not signed in. */
  my_amount_cents: number;
  my_boost_count: number;
  my_last_paid_at: string | null;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<BoostSummaryResponse | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const podcastId = req.query.id as string;
  const rawHandle = req.query.x_handle as string | undefined;
  const rawNomineeProfileId = req.query.nominee_profile_id as string | undefined;

  if (!podcastId) {
    return res.status(400).json(errorResponse("Podcast ID is required"));
  }

  // Nominee identity: profile id is canonical (works for X-less nominees);
  // x_handle remains as the legacy lookup.
  const nomineeProfileId = isUuid(rawNomineeProfileId) ? rawNomineeProfileId : null;
  if (rawNomineeProfileId && !nomineeProfileId) {
    return res.status(400).json(errorResponse("Invalid nominee_profile_id"));
  }
  const normalizedHandle = formatTwitterHandle(rawHandle ?? null);
  if (!nomineeProfileId && !normalizedHandle) {
    return res.status(400).json(errorResponse("nominee_profile_id or x_handle is required"));
  }

  const supabase = createBackendServiceRoleClient();

  // The public totals, started before the viewer lookup so the two overlap.
  const summaryPromise = getBoostSummary(supabase, {
    podcastId,
    nomineeProfileId,
    xHandle: normalizedHandle,
  });

  // Optional auth — anonymous read returns my_amount_cents = 0.
  let profileId: string | null = null;
  try {
    const userClient = createBackendSupabaseClient(req);
    profileId = await getAllAuthUserProfileId(req, userClient);
  } catch {
    profileId = null;
  }

  const myPromise = profileId
    ? supabase
        .from("nomination_boosts")
        .select("amount_cents, paid_at")
        .eq("podcast_id", podcastId)
        .eq(
          nomineeProfileId ? "nominee_profile_id" : "x_handle",
          nomineeProfileId ?? normalizedHandle
        )
        .eq("status", "paid")
        .eq("profile_id", profileId)
        // One caller's own boosts on one nomination — this was unbounded.
        // 20 is generous headroom over any realistic count, not a real cap.
        .limit(20)
    : Promise.resolve({ data: [] as { amount_cents: number; paid_at: string | null }[], error: null });

  const [summaryResult, { data: myData, error: myError }] = await Promise.all([
    summaryPromise,
    myPromise,
  ]);

  if (!summaryResult.body.success || !summaryResult.body.data) {
    return sendServiceResult(res, summaryResult);
  }

  // The boosts RPC does not exist in this environment: everything reads zero,
  // the viewer's own figures included.
  if (summaryResult.rpcMissing) {
    return res.status(200).json(
      successResponse<BoostSummaryResponse>({
        ...summaryResult.body.data,
        my_amount_cents: 0,
        my_boost_count: 0,
        my_last_paid_at: null,
      })
    );
  }

  if (myError && (myError as { code?: string }).code !== "42P01") {
    // Don't fail the whole call just because the "my" portion broke; log + keep aggregate.
    console.error("Error fetching my boosts:", myError);
  }

  const myRows = (myData ?? []) as { amount_cents: number; paid_at: string | null }[];
  const myAmount = myRows.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);
  const myLastPaidAt = myRows
    .map((r) => r.paid_at)
    .filter((t): t is string => !!t)
    .sort()
    .pop() ?? null;

  const summary: BoostSummaryResponse = {
    ...summaryResult.body.data,
    my_amount_cents: myAmount,
    my_boost_count: myRows.length,
    my_last_paid_at: myLastPaidAt,
  };

  return res.status(200).json(successResponse(summary));
}
