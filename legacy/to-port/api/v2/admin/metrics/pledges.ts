import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

export interface AdminPledgeMetricsPayload {
  totalAmountCents: number;
  totalPledges: number;
}

function readNonNegativeInteger(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid ${field} returned by get_recent_pledge_totals`);
  }
  return parsed;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<AdminPledgeMetricsPayload | null>>
) {
  const gate = await requireAdmin(req, res as NextApiResponse<ApiResponse>, {
    allowedMethods: ["GET"],
  });
  if (!gate) return;

  try {
    // One aggregate read owns both cards. Its SQL delegates membership to
    // pledge_counts_publicly, so amount and row count cannot drift apart.
    const { data, error } = await gate.serviceClient.rpc("get_recent_pledge_totals");
    if (error) throw error;

    const row = data?.[0];
    if (!row) {
      throw new Error("get_recent_pledge_totals returned no aggregate row");
    }

    return res.status(200).json(
      successResponse({
        totalAmountCents: readNonNegativeInteger(row.total_amount_cents, "total_amount_cents"),
        totalPledges: readNonNegativeInteger(row.total_pledges, "total_pledges"),
      })
    );
  } catch (error) {
    console.error("[admin metrics] pledge totals read failed", error);
    return res
      .status(500)
      .json(
        errorResponse(
          "admin_pledge_metrics_read_failed",
          "We could not load the pledge metrics."
        )
      );
  }
}
