// DEPRECATED (architecture v2, 2026-10-12): replaced by server-drawn share cards (services/shareImages). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { rowToTemplate } from "@/legacy/pages-router/share-images/lib/admin-share-cards/rowMapper";
import type { PublicShareCardTemplate } from "@/legacy/pages-router/share-images/lib/admin-share-cards/types";

function publicShape(template: ReturnType<typeof rowToTemplate>): PublicShareCardTemplate {
  const { createdBy, archivedAt, ...rest } = template;
  void createdBy; void archivedAt;
  return rest;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PublicShareCardTemplate[]>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: false,
    allowPublicRead: true,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase
    .from("share_card_templates")
    .select("*")
    .eq("is_public", true)
    .is("archived_at", null)
    .order("updated_at", { ascending: false });
  if (error) {
    console.error("[share-cards/templates] list failed", error);
    return res.status(500).json(errorResponse("share_card_templates_list_failed", "Couldn't load share card templates. Please try again."));
  }

  return res.status(200).json(successResponse((data ?? []).map(rowToTemplate).map(publicShape)));
}
