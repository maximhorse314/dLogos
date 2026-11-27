import type { NextApiRequest, NextApiResponse } from "next";
import {
  createBackendSupabaseClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import type { ApiResponse } from "@/types/api";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function getAuthenticatedProfileId(req: NextApiRequest) {
  const user = await getBackendSupabaseUser(req);
  if (!user?.id) {
    throw new Error("Auth error: verified account required");
  }

  const supabase = createBackendSupabaseClient(req);
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("supabase_user_id", user.id)
    .single();

  if (error || !profile?.id) {
    throw new Error("Auth error: verified profile not found");
  }

  // Money ownership is Supabase-user keyed. The public email JWT bridge can mint
  // arbitrary email and dynamic ids, so neither claim is accepted here.
  return profile.id as string;
}

/**
 * THE PLEDGE ADMIN GATE (R5), and it replaces a helper that could not authorize anybody.
 *
 * `getAdminProfileIdFromRequest` used to read `profiles.is_admin` and refuse unless it was
 * true. Nothing in this codebase ever writes that column — the real gate everywhere else is
 * the `@dlogos.xyz` email check in `requireAdmin` — so every pledge admin route was
 * fail-closed for every real admin. That was inert while pledging was dark and is a blocker
 * the moment episode confirmation exists, because confirming an episode IS an admin route:
 * with the old helper in place, no human could confirm one, so no pledge could ever become
 * chargeable. It is deleted rather than fixed, so there is no second gate left to drift.
 *
 * ONE GATE, not a second implementation of the same check. This delegates to `requireAdmin`
 * and adds the one thing the pledge routes need on top of it: the admin's own profile id,
 * for the attribution columns (`release_verified_by`, `confirmed_by`, `reviewed_by`,
 * `set_by`, and each event's `actor_id`).
 *
 * `requireAdmin` OWNS THE RESPONSE on refusal — it answers 401 / 403 / 405 itself and
 * returns null — so a caller's contract is `if (!gate) return;`, and it also runs
 * `withApiSecurity` with `requireAuth`. A route using this must therefore NOT call
 * `withApiSecurity` again: doing both would charge the request against the rate limiter
 * twice and answer 405 from whichever check ran first.
 *
 * ATTRIBUTION IS BEST-EFFORT AND NULLABLE, deliberately, matching what
 * `pages/api/v2/admin/pledges/beneficiaries/index.ts` already established. Authorization is
 * settled by the time we get here — `requireAdmin` has established WHO this is, by email —
 * and every column the id lands in is nullable. Failing a legitimate admin action because a
 * profile id could not be re-derived would trade a real capability for a provenance field.
 */
export interface PledgeAdminGate {
  adminEmail: string;
  serviceClient: SupabaseClient;
  /** Null when the profile id could not be resolved. Authorization does not depend on it. */
  adminProfileId: string | null;
}

/**
 * Generic in the payload so a route keeps its own narrow `NextApiResponse<ApiResponse<X>>`
 * rather than widening it to satisfy a gate. `NextApiResponse` is invariant in its parameter
 * (its `json`/`send` take T), so a single localized cast is what lets one gate serve fourteen
 * differently-typed handlers. Refusals only ever send an `ApiResponse` error envelope, which
 * every payload type admits.
 */
export async function requirePledgeAdmin<T>(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<T>>,
  opts: {
    allowedMethods: ("GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS")[];
    rateLimit?: { maxRequests: number; windowMs: number };
  }
): Promise<PledgeAdminGate | null> {
  const gate = await requireAdmin(req, res as unknown as NextApiResponse<ApiResponse>, opts);
  if (!gate) return null;

  let adminProfileId: string | null = null;
  try {
    adminProfileId = await getAuthenticatedProfileId(req);
  } catch {
    adminProfileId = null;
  }

  return { ...gate, adminProfileId };
}
