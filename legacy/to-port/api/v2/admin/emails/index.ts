import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { isDLogosEmail } from "@/utils/utils";

// GET /api/v2/admin/emails
// Proxies Resend's list emails API for admin read-only dashboard.
// Query params: limit (1-100, default 20), after (cursor), before (cursor)
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!sec || !("success" in sec) || !sec.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  try {
    // Admin guard
    const supabase = createBackendSupabaseClient(req);
    const { supabaseUserId } = await getDeepAuthUserIds(req);
    if (!supabaseUserId) return res.status(401).json(errorResponse("Authentication required"));

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("email")
      .eq("supabase_user_id", supabaseUserId)
      .single();

    if (profileError || !profile?.email || !isDLogosEmail(profile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    // Parse query params
    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 20, 1), 100);
    const after = req.query.after as string | undefined;
    const before = req.query.before as string | undefined;

    // Build Resend API URL
    const params = new URLSearchParams();
    params.set("limit", limit.toString());
    if (after) params.set("after", after);
    if (before) params.set("before", before);

    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) {
      return res.status(500).json(errorResponse("Email service not configured"));
    }

    const resendResponse = await fetch(`https://api.resend.com/emails?${params.toString()}`, {
      headers: {
        "Authorization": `Bearer ${resendApiKey}`,
      },
    });

    if (!resendResponse.ok) {
      const errorBody = await resendResponse.text();
      console.error("Resend API error:", resendResponse.status, errorBody);
      return res.status(502).json(errorResponse("Failed to fetch emails from provider"));
    }

    const resendData = await resendResponse.json();

    return res.status(200).json(successResponse(resendData));
  } catch (e) {
    console.error("Admin emails error:", e);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
