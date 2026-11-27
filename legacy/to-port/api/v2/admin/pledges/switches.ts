import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { sendService } from "@/admin-legacy/lib/api/sendService";
import { getDb } from "@/db/client";
import { listPledgeSwitches, setNominationPledgeOverride } from "@/services/pledges/pledgeSwitches";

/**
 * GET / PATCH /api/v2/admin/pledges/switches: where pledging is on (the /admin Pledges pane), and a
 * nomination's own override. Admins only; the body is `services/pledges/pledgeSwitches.ts`, which
 * the Admin Hub's Server Action calls too.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "PATCH"] });
  if (!gate) return;
  const db = await getDb();

  if (req.method === "GET") {
    try {
      return res.status(200).json(successResponse(await listPledgeSwitches(db)));
    } catch (error) {
      console.error("[admin/pledges/switches] list failed:", error);
      return res.status(500).json(errorResponse("pledge_switches_read_failed", "Could not load where pledging is on. Try again."));
    }
  }
  return sendService(res, () => setNominationPledgeOverride(db, req.body), "Pledging switch saved.");
}
