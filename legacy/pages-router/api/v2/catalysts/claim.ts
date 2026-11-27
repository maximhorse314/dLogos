import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { xIdentityOf } from "@/lib/catalysts/xIdentity";
import { claimCatalystInvites, loadChampionVote } from "@/services/catalysts";
import type { ApiResponse } from "@/types/api";

/**
 * POST /api/v2/catalysts/claim — the signed-in person claims every open invite for
 * the X handle they proved they own.
 *
 * Needs the fan's Supabase session (Bearer). The handle comes from the session's X
 * identity (`xIdentityOf`), the profile from `supabase_user_id`; the body is ignored,
 * so nobody can claim for a handle they did not sign in with.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("method_not_allowed", "This action is not supported."));
  }

  const user = await getBackendSupabaseUser(req);
  if (!user) {
    return res.status(401).json(errorResponse("x_sign_in_required", "Sign in with X to claim this."));
  }
  const identity = xIdentityOf(user);
  if (!identity) {
    return res
      .status(403)
      .json(errorResponse("x_required", "Sign in with X to claim this. We check your handle with X."));
  }

  const service = createBackendServiceRoleClient();
  const { data: profile, error } = await service.from("profiles").select("id, x_handle, email, first_name, last_name, username").eq("supabase_user_id", user.id).maybeSingle();
  if (error) {
    console.error("[catalysts] claim: claimer profile read failed", error);
    return res.status(500).json(errorResponse("claim_failed", "We couldn't make you a champion just now. Please try again in a moment."));
  }
  if (!profile) {
    return res.status(409).json(errorResponse("profile_missing", "Finish signing in, then claim again."));
  }

  const claimer = profile as {
    id: string;
    x_handle: string | null;
    email: string | null;
    first_name: string | null;
    last_name: string | null;
    username: string | null;
  };
  const result = await claimCatalystInvites(service, { identity, profileId: claimer.id, profileHandle: claimer.x_handle });
  const claimed = result.body.success ? result.body.data : null;
  if (claimed) {
    // Championing also counts as their vote; the page casts it through the vote chokepoint.
    claimed.vote = await loadChampionVote(service, {
      nominations: claimed.nominations,
      voter: {
        email: claimer.email ?? user.email ?? null,
        first_name: claimer.first_name,
        last_name: claimer.last_name,
        username: claimer.username,
      },
    }).catch((err) => {
      console.error("[catalysts] claim: champion vote read failed", err);
      return null;
    });
  }
  return sendServiceResult(res, result);
}
