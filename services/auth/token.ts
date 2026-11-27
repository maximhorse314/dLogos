import jwt from "jsonwebtoken";
import { AppError } from "@/lib/errors";
import type { TokenIdentity } from "./types";

const SESSION_TOKEN_TTL_SECONDS = 3600;
/** `iat` is set back to absorb clock skew between us and Supabase. */
const IAT_SKEW_SECONDS = 600;

/**
 * Signs a short-lived API token for a verified identity: `getAllAuthUserProfileId` resolves it by
 * `profile_id`, RLS reads its `email`. The only signer of such tokens.
 */
export function signIdentityToken(identity: TokenIdentity, ttlSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    { email: identity.email, profile_id: identity.profile_id, role: "anon", iat: now - IAT_SKEW_SECONDS, exp: now + ttlSeconds },
    process.env.SUPABASE_JWT_SECRET!,
  );
}

/**
 * The browser's API token (`/api/v2/generate-jwt`): signed only for the caller's verified identity
 * cookie, never for an address the caller names. `sign_in` without one.
 */
export function mintSessionToken(identity: TokenIdentity | null): { access_token: string } {
  if (!identity) throw new AppError("sign_in", { details: { reason: "no_identity_cookie" } });
  return { access_token: signIdentityToken(identity, SESSION_TOKEN_TTL_SECONDS) };
}
