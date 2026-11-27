import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { fetchDisbursementQueues } from "@/services/pledges";
import type { DisbursementQueues } from "@/interfaces/pledge";
import { getDb } from "@/db/client";

/**
 * GET /api/v2/admin/pledges/disbursements
 *
 * Returns both disbursement queues — send-now (batched per org) and
 * send-later (batched per nomination+org) — so the admin Disbursements
 * tab can render both sections in a single round-trip.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<DisbursementQueues | null>>
) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;

  try {
    const queues = await fetchDisbursementQueues(await getDb());
    return res.status(200).json(successResponse(queues));
  } catch (error) {
    console.error("Failed to fetch disbursement queues:", error);
    return res
      .status(500)
      .json(errorResponse("disbursement_queues_fetch_failed", "Couldn't load the disbursement queues. Please try again."));
  }
}
