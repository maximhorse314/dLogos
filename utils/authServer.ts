import type { NextApiRequest } from "next";
import { getBackendSupabaseUser } from "@/services/backendAuthService";
import jwt from "jsonwebtoken";
import type { AuthUserIds } from "@/utils/auth";
import { callService } from "@/lib/services/callService";
import { findAuthProfileId, type AuthIdentity } from "@/services/auth";

// Server-only: verifies Dynamic-issued JWTs against SUPABASE_JWT_SECRET.
// Split out of utils/auth.ts (2026-09) because the jsonwebtoken import
// pulled ~223KB of Node crypto polyfills (bn.js, elliptic, hash.js,
// browserify-sign, stream, buffer — see next.config.js's webpack
// `crypto: false` fallback) into the client bundle via every client
// component that imported anything else from utils/auth.ts.
const getServerUserFromToken = async (authorization?: string) => {
  if (!authorization) {
    throw new Error("Auth error: No authorization header provided");
  }

  const authToken = authorization.replaceAll("Bearer ", "");

  try {
    const user = await jwt.verify(
      authToken,
      process.env.SUPABASE_JWT_SECRET as string,
    );

    if (!user) {
      throw new Error("Auth error: No Server User");
    }

    return user;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw new Error("Auth error: Invalid server token");
    } else if (error instanceof jwt.TokenExpiredError) {
      throw new Error("Auth error: Server token expired");
    } else {
      throw new Error(`Auth error: ${(error as Error).message}`);
    }
  }
};

/**
 * Extracts user IDs from both Supabase and Server authentication
 * @param req - Next.js API request object
 * @returns Object containing supabaseUserId and/or dynamicUserId
 * @throws Error if no authenticated user found
 */
export async function getDeepAuthUserIds(req: NextApiRequest): Promise<AuthUserIds> {
  let supabaseUserId, dynamicUserId;

  const user = await getBackendSupabaseUser(req);

  if (user && user.id) {
    // Check supabase user
    supabaseUserId = user.id;
  }
  // If supabase user is null, try to get server user
  else {
    const serverUser = await getServerUserFromToken(req.headers.authorization);
    if (serverUser) {
      dynamicUserId = (serverUser as any).dynamic_user_id;
      if (!dynamicUserId) {
        throw new Error("Auth error: No authenticated user found");
      }
    } else {
      throw new Error("Auth error: No authenticated user found");
    }
  }

  return { supabaseUserId, dynamicUserId };
}

async function getAllAuthUserIds(req: NextApiRequest): Promise<AuthUserIds & { profileId?: string }> {
  let supabaseUserId, dynamicUserId, email, profileId;

  const user = await getBackendSupabaseUser(req);

  if (user && user.id) {
    // Check supabase user
    supabaseUserId = user.id;
  }
  // If supabase user is null, try to get server user
  else {
    const serverUser = await getServerUserFromToken(req.headers.authorization);
    if (serverUser) {
      dynamicUserId = (serverUser as any).dynamic_user_id;
      // Our own tokens (`services/auth` `signIdentityToken`: `callOwnApi` and `/api/v2/generate-jwt`)
      // name the verified identity cookie's profile; nothing signs an address a caller chose.
      const claim = (serverUser as any).profile_id;
      if (typeof claim === "string" && claim) profileId = claim;
      if (!dynamicUserId && !profileId) {
        email = (serverUser as any).email;
        if (!email) {
          throw new Error("Auth error: No authenticated user found");
        }
      }
    } else {
      throw new Error("Auth error: No authenticated user found");
    }
  }

  return { supabaseUserId, dynamicUserId, email, profileId };
}

const PROFILE_NOT_FOUND = "Auth error: User profile not found. Please complete your profile first.";

/** The profile a resolved identity names (`services/auth` `findAuthProfileId`), or the old not-found error. */
async function profileIdOf(identity: AuthIdentity): Promise<string> {
  const { data } = await callService(findAuthProfileId, identity);
  if (!data) throw new Error(PROFILE_NOT_FOUND);
  return data;
}

/**
 * The deep-signed-in caller's profile id (Supabase user, else Dynamic user). The second argument is
 * ignored: it was the supabase-js client these reads used before they moved to `services/auth`.
 */
export async function getDeepAuthUserProfileId(req: NextApiRequest, _client?: unknown): Promise<string> {
  const { supabaseUserId, dynamicUserId } = await getDeepAuthUserIds(req);
  return profileIdOf({ supabaseUserId, dynamicUserId });
}

/** Any signed-in caller's profile id: our token's profile id, else Supabase, Dynamic, then the address. */
export async function getAllAuthUserProfileId(req: NextApiRequest, _client?: unknown): Promise<string> {
  const { supabaseUserId, dynamicUserId, email, profileId } = await getAllAuthUserIds(req);
  return profileIdOf({ profileId, supabaseUserId, dynamicUserId, email });
}
