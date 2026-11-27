import type { NextApiRequest, NextApiResponse } from "next";
import { AuthSchema } from "@/schemas/auth";
import { createBackendSupabaseClient, createBackendServiceRoleClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { identityCookies, clearedIdentityCookies } from "@/utils/serverIdentity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { isSignedInProfile, signIn } from "@/services/auth";

// Sign-in and sign-out. The flows live in `services/auth` (`signIn`, by `action`); this route
// parses, resolves the request (its Supabase user, its origin), issues the identity cookie for a
// signed-in profile and sends the envelope. docs/features/auth/playbook.md

/** The request's own origin (the deployment's host), for the code email's link. */
function requestOrigin(req: NextApiRequest): string {
  const host = (req.headers["x-forwarded-host"] as string | undefined) ?? req.headers.host;
  if (!host) return process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
  const proto = (req.headers["x-forwarded-proto"] as string | undefined) ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  // Apply security for authentication endpoint
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 requests per minute
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Short-circuit logout — clears the identity cookie. Doesn't go through
  // AuthSchema since no other fields are needed.
  if (req.body?.action === "logout") {
    res.setHeader("Set-Cookie", clearedIdentityCookies());
    return res.status(200).json(successResponse({ logged_out: true }));
  }

  const result = AuthSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json(errorResponse(result.error.message));
  }

  const { x_handle: rawXHandle, ...input } = result.data;
  // profiles.x_handle is @-prefixed lowercase; normalize at the entry point.
  const x_handle = rawXHandle ? formatTwitterHandle(rawXHandle) ?? undefined : undefined;

  const outcome = await signIn(
    {
      db: createBackendSupabaseClient(req),
      serviceDb: createBackendServiceRoleClient(),
      codeSender: createBackendSupabaseClient().auth,
      origin: requestOrigin(req),
      authUser: () => getBackendSupabaseUser(req),
    },
    { ...input, x_handle },
  );

  const profile = outcome.body.data;
  if (outcome.body.success && isSignedInProfile(profile)) {
    res.setHeader(
      "Set-Cookie",
      identityCookies({ id: profile.id, email: profile.email, x_handle: profile.x_handle ?? null }),
    );
  }
  return sendServiceResult(res, outcome);
}
