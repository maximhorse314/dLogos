import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { listPaidBoosts, type MyBoostRow } from "@/services/nominationBoosts";

/**
 * The caller's OWN boosts, across every nomination they have backed.
 *
 * This is the read that did not exist. `nomination_boosts` was only ever
 * queryable per (podcast, nominee) through `/api/v2/podcasts/[id]/boost-history`,
 * so no surface could answer "has THIS fan boosted this nomination" without one
 * request per campaign. The fan dashboard needs exactly that, for the whole
 * board at once, to count boosts honestly and to stop offering a boost to
 * someone who has already made one.
 *
 * Deliberately SELF-SCOPED and authenticated rather than `/profiles/[username]/boosts`:
 * the per-nomination history is already public, but a single endpoint that
 * assembles one person's whole giving history across the platform is a
 * different object, and nothing needs it except that person's own dashboard.
 */

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Both auth paths are real: a Supabase session carries user.email, the custom
  // email JWT carries a bare `email` (see checkAuthentication in apiSecurity).
  const auth = securityCheck.authResult as { user?: { email?: string }; email?: string };
  const email = auth?.user?.email ?? auth?.email;
  if (!email) {
    return res
      .status(401)
      .json(
        errorResponse(
          "no_caller_email",
          "We could not confirm who you are. Please sign in again.",
        ),
      );
  }

  try {
    const supabase = createBackendServiceRoleClient();

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", email.toLowerCase())
      .maybeSingle();

    if (profileError) {
      console.error("[boosts/mine] profile lookup failed:", profileError);
      return res
        .status(500)
        .json(errorResponse("profile_lookup_failed", "We could not load your boosts."));
    }

    // No profile row yet is not an error: a shallow-auth fan who has never
    // boosted simply has nothing to report.
    if (!profile?.id) {
      return res.status(200).json(successResponse({ boosts: [] as MyBoostRow[] }));
    }

    return sendServiceResult(res, await listPaidBoosts(supabase, profile.id));
  } catch (err) {
    console.error("[boosts/mine] unexpected error:", err);
    return res
      .status(500)
      .json(errorResponse("unexpected_error", "We could not load your boosts."));
  }
}
