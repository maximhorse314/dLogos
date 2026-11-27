import jwt from "jsonwebtoken";
import { authHintCookie, SESSION_MAX_AGE_SECONDS } from "@/utils/authHint";
import type { IncomingMessage } from "http";

const COOKIE_NAME = "dlogos_user";
const TTL_SECONDS = SESSION_MAX_AGE_SECONDS; // 30 days, the layout hint's too

export type ServerIdentity = {
  profile_id: string;
  email: string;
  x_handle: string | null;
  /**
   * The Supabase user verified when this cookie was minted (the deep sign-ins), and the profile's own
   * linked user then; absent for the email-only sign-in. A server read of the fan's money keys on it,
   * and checks it is still the profile's linked user (docs/features/auth/playbook.md).
   */
  supabase_user_id?: string | null;
};

type ProfileLike = {
  id: string;
  email: string | null | undefined;
  x_handle: string | null | undefined;
  supabase_user_id?: string | null;
};

function getSecret(): string {
  const secret = process.env.DLOGOS_USER_COOKIE_SECRET;
  if (!secret) {
    throw new Error("DLOGOS_USER_COOKIE_SECRET is not set");
  }
  return secret;
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const piece of header.split(";")) {
    const idx = piece.indexOf("=");
    if (idx === -1) continue;
    const k = piece.slice(0, idx).trim();
    const v = piece.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function readServerIdentity(
  req: { headers: { cookie?: string } } | IncomingMessage,
): ServerIdentity | null {
  const cookieHeader = req.headers.cookie;
  const cookies = parseCookieHeader(cookieHeader);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;

  try {
    const payload = jwt.verify(token, getSecret()) as {
      profile_id?: string;
      email?: string;
      x_handle?: string | null;
      sb?: string;
    };
    if (!payload.profile_id || !payload.email) return null;
    return {
      profile_id: payload.profile_id,
      email: payload.email,
      x_handle: payload.x_handle ?? null,
      ...(payload.sb ? { supabase_user_id: payload.sb } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * The identity cookie's signed value for a profile (it must have an address). `verifiedSupabaseUserId`
 * is the Supabase user a deep sign-in verified in this very request: carried (`sb`) only when it is the
 * profile's linked user, never from anything the browser sends.
 */
export function identityToken(profile: ProfileLike, verifiedSupabaseUserId?: string | null): string {
  if (!profile.id || !profile.email) {
    throw new Error("Cannot build identity cookie without id and email");
  }
  const sb = verifiedSupabaseUserId && profile.supabase_user_id === verifiedSupabaseUserId ? { sb: verifiedSupabaseUserId } : {};
  return jwt.sign({ profile_id: profile.id, email: profile.email, x_handle: profile.x_handle ?? null, ...sb }, getSecret(), { expiresIn: TTL_SECONDS });
}

/** The identity cookie's lifetime, in seconds. */
export const IDENTITY_TTL_SECONDS = TTL_SECONDS;

/** Seconds until the request's identity token expires: 0 when it is missing, invalid or expired.
 *  The browser's hint repair gives the hint this lifetime, so the hint ends with the identity. */
export function identitySecondsLeft(req: { headers: { cookie?: string } } | IncomingMessage, now = Date.now()): number {
  const token = parseCookieHeader(req.headers.cookie)[COOKIE_NAME];
  if (!token) return 0;
  try {
    const { exp } = jwt.verify(token, getSecret()) as { exp?: number };
    return exp ? Math.max(0, Math.floor(exp - now / 1000)) : 0;
  } catch {
    return 0;
  }
}

export function buildIdentityCookie(profile: ProfileLike): string {
  const token = identityToken(profile);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL_SECONDS}${secure}`;
}

export function buildClearedIdentityCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export const IDENTITY_COOKIE_NAME = COOKIE_NAME;

/** The identity cookie plus its readable layout hint (utils/authHint.ts): set together, always. */
export function identityCookies(profile: ProfileLike): string[] {
  return [buildIdentityCookie(profile), authHintCookie(true)];
}

/** Clears the identity cookie and its layout hint together. */
export function clearedIdentityCookies(): string[] {
  return [buildClearedIdentityCookie(), authHintCookie(false)];
}
