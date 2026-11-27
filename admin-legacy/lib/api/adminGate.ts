import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import type { ApiResponse } from "@/types/api";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { HubViewer } from "@/services/podcasts";
import { getDb } from "@/db/client";
import { ANY_PODCAST, hubRole, resolveActor, type PodcastTarget } from "@/services/admin/actor";

export { ANY_PODCAST };

interface AdminGateResult {
  adminEmail: string;
  /**
   * The admin's `auth.users.id`, for the columns that record WHO did something.
   *
   * NULL-ABLE ON PURPOSE, and it is not the email: every `created_by` column in
   * this schema is `uuid REFERENCES auth.users(id)`, so writing the email would be
   * a `22P02 invalid input syntax for type uuid` and fail the whole write. An admin
   * authenticated through the custom-JWT path has no Supabase user, so the id is
   * genuinely absent there — the columns are nullable and an unattributed row beats
   * a rejected one.
   */
  adminUserId: string | null;
  serviceClient: SupabaseClient;
}

interface HubGateResult extends AdminGateResult {
  /** `adminEmail` is the caller's email either way; this says which grant passed. */
  role: HubViewer;
}

interface GateOptions {
  allowedMethods: ("GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS")[];
  rateLimit?: { maxRequests: number; windowMs: number };
}

/**
 * Security wrapper + the caller's verified identity, shared by both gates.
 * Sends the 401/405 itself and returns null on failure.
 */
async function authenticate(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  opts: GateOptions
): Promise<{ email: string | undefined; userId: string | null } | null> {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: [...opts.allowedMethods, "OPTIONS"],
    requireAuth: true,
    rateLimit: opts.rateLimit ?? { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return null;

  if (!opts.allowedMethods.includes(req.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE")) {
    res.status(405).json(errorResponse("Method not allowed"));
    return null;
  }

  const actor = await resolveActor(getDb, req.headers.authorization);
  if (!actor) {
    res.status(401).json(errorResponse("Authentication required"));
    return null;
  }
  return actor;
}

/**
 * Canonical admin gate for all /api/v2/admin/* endpoints.
 *
 * Returns { adminEmail, serviceClient } on success, or sends a 401/403/405
 * response and returns null on failure. Callers should bail early when
 * null is returned.
 */
export async function requireAdmin(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  opts: GateOptions
): Promise<AdminGateResult | null> {
  const actor = await authenticate(req, res, opts);
  if (!actor) return null;
  if (!actor.email || !isDLogosEmail(actor.email)) {
    res.status(403).json(errorResponse("Admin access required"));
    return null;
  }
  return { adminEmail: actor.email, adminUserId: actor.userId, serviceClient: createBackendServiceRoleClient() };
}

/**
 * The Admin Hub gate: a dLogos admin, OR a manager of the podcast this request
 * is about (`podcast_managers`). `podcastId` is read only after the caller is
 * authenticated and is not an admin; it returns null for anything a manager may
 * not touch (a speaker page, an unreadable ref), which answers 403, or
 * `ANY_PODCAST` for a read that names no page.
 *
 * `role` tells the route which one passed, for the writes that narrow further
 * for a manager (see /api/v2/admin/manage).
 */
export async function requireHubAccess(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  opts: GateOptions & { podcastId: () => PodcastTarget }
): Promise<HubGateResult | null> {
  const actor = await authenticate(req, res, opts);
  if (!actor) return null;
  const serviceClient = createBackendServiceRoleClient();
  const role = await hubRole(await getDb(), { actor, podcastId: opts.podcastId() });
  if (!role || !actor.email) {
    res.status(403).json(errorResponse("Admin access required", "This account can't manage this page."));
    return null;
  }
  return { adminEmail: actor.email, adminUserId: actor.userId, serviceClient, role };
}
