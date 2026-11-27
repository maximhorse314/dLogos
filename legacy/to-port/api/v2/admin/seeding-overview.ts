import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import type {
  SeedingOverviewResponse,
  SeedingOverviewRow,
  PageType,
} from "@/components/admin/seedingTracker/types";

const ALLOWED_TYPES: ReadonlySet<string> = new Set(["all", "podcast", "nomination", "speaker"]);
const ALLOWED_SORTS: ReadonlySet<string> = new Set([
  "recency_desc",
  "recency_asc",
  "seeded_desc",
  "seeded_asc",
]);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<SeedingOverviewResponse>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const supabase = createBackendSupabaseClient(req);

  let adminEmail: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);
    if (email) {
      adminEmail = email;
    } else if (supabaseUserId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("email")
        .eq("supabase_user_id", supabaseUserId)
        .single();
      adminEmail = profile?.email;
    }
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }
  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  const rawType = typeof req.query.type === "string" ? req.query.type : "all";
  const type = ALLOWED_TYPES.has(rawType) ? rawType : "all";
  const search =
    typeof req.query.search === "string" && req.query.search.trim().length > 0
      ? req.query.search.trim()
      : null;
  const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 50) || 50));
  const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
  const rawSort = typeof req.query.sort === "string" ? req.query.sort : "recency_desc";
  const sort = ALLOWED_SORTS.has(rawSort) ? rawSort : "recency_desc";

  // Use service-role client for the RPC call — EXECUTE is granted to
  // service_role only. Admin gate above (isDLogosEmail) prevents misuse.
  const serviceClient = createBackendServiceRoleClient();
  const { data, error } = await serviceClient.rpc("get_admin_seeding_overview", {
    p_type: type,
    p_search: search,
    p_limit: limit,
    p_offset: offset,
    p_sort: sort,
  });

  if (error) {
    console.error("[seeding-overview] RPC error:", error);
    return res.status(500).json(errorResponse("Failed to load seeding overview"));
  }

  const rows: SeedingOverviewRow[] = (data ?? []).map((r: any) => ({
    page_id: r.page_id,
    page_type: r.page_type as PageType,
    name: r.name,
    subtitle: r.subtitle ?? "",
    image_url: r.image_url ?? null,
    href: r.href,
    section_flags: (r.section_flags ?? {}) as Record<string, boolean>,
    sections_seeded: Number(r.sections_seeded ?? 0),
    sections_total: Number(r.sections_total ?? 0),
    last_seeded_at: r.last_seeded_at ?? null,
    nominations_count: r.nominations_count == null ? null : Number(r.nominations_count),
  }));

  const total = data && data.length > 0 ? Number(data[0].total_count ?? 0) : 0;

  return res.status(200).json(successResponse({ rows, total }));
}
