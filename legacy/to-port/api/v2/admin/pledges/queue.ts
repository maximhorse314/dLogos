import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { fetchReleaseQueue } from "@/services/pledges";
import type { AdminReleaseQueueItem } from "@/interfaces/pledge";
import { getDb } from "@/db/client";

/**
 * The catch answers 500, not 403. Every one of these routes used to report a failed READ as
 * "forbidden", because the gate and the read shared one try block: `requirePledgeAdmin` now owns
 * authorization and answers 401/403 itself, so anything reaching this catch is a failure rather
 * than a permission, and telling an admin their access was refused would send them to the wrong
 * person.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<AdminReleaseQueueItem[] | null>>
) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;

  try {
    const queue = await fetchReleaseQueue(await getDb());
    return res.status(200).json(successResponse(queue));
  } catch (error) {
    console.error("Failed to fetch pledge release queue:", error);
    return res
      .status(500)
      .json(errorResponse("release_queue_read_failed", "We could not load the release queue just now."));
  }
}
