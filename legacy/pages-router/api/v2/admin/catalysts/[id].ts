import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/lib/api/adminGate";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { errorResponse } from "@/utils/apiHelpers";
import { removeCatalyst, setCatalystClaimed } from "@/services/catalysts";
import { CatalystIdSchema, CatalystUpdateBodySchema } from "@/schemas/catalysts";
import type { ApiResponse } from "@/types/api";

/**
 * /api/v2/admin/catalysts/:id (admins only)
 *   PATCH  { claimed }  mark claimed for someone who said yes where we can't verify, or undo
 *   DELETE             remove the catalyst (a removal request): their credit and rally link go
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const admin = await requireAdmin(req, res, { allowedMethods: ["PATCH", "DELETE"], rateLimit: { maxRequests: 30, windowMs: 60_000 } });
  if (!admin) return;

  const id = CatalystIdSchema.safeParse(req.query.id);
  if (!id.success) {
    return res.status(400).json(errorResponse("invalid_catalyst", "That catalyst is not valid."));
  }

  if (req.method === "DELETE") {
    return sendServiceResult(res, await removeCatalyst(admin.serviceClient, id.data));
  }

  const body = CatalystUpdateBodySchema.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json(errorResponse("invalid_update", "Say whether the catalyst has claimed it."));
  }
  return sendServiceResult(res, await setCatalystClaimed(admin.serviceClient, id.data, body.data.claimed));
}
