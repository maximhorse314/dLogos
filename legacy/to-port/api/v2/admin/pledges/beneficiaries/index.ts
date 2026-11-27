import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { sendService } from "@/admin-legacy/lib/api/sendService";
import { getDb } from "@/db/client";
import { getAuthenticatedProfileId } from "@/admin-legacy/lib/pledging/http";
import { assignBeneficiary, listBeneficiaryAssignments, removeBeneficiary } from "@/services/pledges/beneficiaryAdmin";

/**
 * GET / POST / DELETE /api/v2/admin/pledges/beneficiaries: a nomination's beneficiaries (the
 * /admin Pledges pane). Admins only; the body is `services/pledges/beneficiaryAdmin.ts`, which the
 * Admin Hub's Causes actions call too. NOT GATED by the pledge kill-switches, deliberately: setting a
 * recipient has to happen before pledging is unpaused (the reasoning is in the service).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "POST", "DELETE"] });
  if (!gate) return;
  const db = await getDb();

  if (req.method === "GET") {
    const one = (v: unknown) => (typeof v === "string" ? v : null);
    return sendService(res, () => listBeneficiaryAssignments(db, { podcastId: one(req.query.podcast_id), nomineeProfileId: one(req.query.nominee_profile_id) }));
  }
  if (req.method === "DELETE") return sendService(res, () => removeBeneficiary(db, req.body), "Beneficiary removed.");

  // Attribution is best-effort: `requireAdmin` already established who this is by email.
  const adminProfileId = await getAuthenticatedProfileId(req).catch(() => null);
  return sendService(res, () => assignBeneficiary(db, { body: req.body, adminProfileId }), "Beneficiary saved.");
}
