import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!sec || !("success" in sec) || !sec.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  try {
    const supabase = createBackendSupabaseClient(req);
    const { supabaseUserId } = await getDeepAuthUserIds(req);
    if (!supabaseUserId) return res.status(401).json(errorResponse("Authentication required"));

    const { data, error } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, x_handle, image_url, email")
      .eq("supabase_user_id", supabaseUserId)
      .single();

    if (error || !data) {
      return res.status(404).json(errorResponse("Admin profile not found"));
    }
    if (!data.email || !isDLogosEmail(data.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    return res.status(200).json(
      successResponse({
        id: data.id,
        first_name: data.first_name,
        last_name: data.last_name,
        x_handle: data.x_handle,
        image_url: data.image_url,
      })
    );
  } catch (e) {
    console.error("[admin/me] internal error", e);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
