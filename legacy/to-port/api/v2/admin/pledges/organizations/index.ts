import type { NextApiRequest, NextApiResponse } from "next";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { sendService } from "@/admin-legacy/lib/api/sendService";
import { listAdminOrganizations } from "@/services/pledges/beneficiaryAdmin";
import { getDb } from "@/db/client";

/** GET /api/v2/admin/pledges/organizations: the verified directory (`listAdminOrganizations`, which the Admin Hub's action calls too). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;
  const db = await getDb();
  return sendService(res, () => listAdminOrganizations(db));
}
