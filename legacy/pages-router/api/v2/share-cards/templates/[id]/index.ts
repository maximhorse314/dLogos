// DEPRECATED (architecture v2, 2026-10-12): replaced by server-drawn share cards (services/shareImages). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { rowToTemplate } from "@/legacy/pages-router/share-images/lib/admin-share-cards/rowMapper";
import type { PublicShareCardTemplate } from "@/legacy/pages-router/share-images/lib/admin-share-cards/types";

const UUID = z.string().uuid();

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PublicShareCardTemplate>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: false,
    allowPublicRead: true,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase
    .from("share_card_templates")
    .select("*")
    .eq("id", idResult.data)
    .eq("is_public", true)
    .is("archived_at", null)
    .single();
  if (error || !data) return res.status(404).json(errorResponse("Not found"));

  const t = rowToTemplate(data);
  const { createdBy, archivedAt, ...publicView } = t;
  void createdBy; void archivedAt;
  return res.status(200).json(successResponse(publicView));
}
