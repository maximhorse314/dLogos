import { loadFrontendAuth } from "@/services/frontendAuthLoader";
import { getCustomSessionToken, getUserInfo } from "@/utils/userStorage";
import type { User } from "@supabase/supabase-js";

export interface AuthUserIds {
  supabaseUserId?: string;
  dynamicUserId?: string;
  email?: string;
}

// Server-only auth (jsonwebtoken, NextApiRequest-based helpers) lives in
// utils/authServer.ts — keep this file free of that import. jsonwebtoken
// pulls in ~223KB of Node crypto polyfills (bn.js, elliptic, hash.js,
// browserify-sign, stream, buffer) that next.config.js's webpack
// `crypto: false` fallback silently substitutes into the client bundle,
// and every client component importing anything from this file would ship
// them.

/**
 * Retrieves an access token for frontend authentication with fallback support for multiple auth methods.
 * 
 * This function implements a hierarchical authentication flow:
 * 1. **Primary**: Attempts to get Supabase session access token (for email/X auth users)
 * 2. **Fallback**: Retrieves custom session token for web3/Dynamic auth users
 * 
 * The function supports both authentication methods defined in the dLogos system:
 * - **Supabase Auth**: Email verification with OTP, X account verification
 * - **Dynamic Auth**: Wallet connection authentication
 * 
 * @returns Promise that resolves to a valid access token string
 * @throws Error when no valid session is found or authentication fails
 */
const NO_SESSION = "Authentication required: No valid session found";

export async function getFEAccessToken(): Promise<string> {
  try {
    const { data, error: sessionError } = await (await loadFrontendAuth()).getSession();
    const accessToken = data?.session?.access_token;

    // If supabase session is not null, return the session (access token)
    if (!sessionError && accessToken) {
      return accessToken;
    }

    // If no Supabase session, try to get custom session token
    const customToken = await getCustomSessionToken(
      getUserInfo()?.email
    );
    
    if (customToken) {
      return customToken;
    }

    // If no custom token available, throw error
    throw new Error(NO_SESSION);

  } catch (error) {
    // A signed-out visitor has no session: expected (every optional-token read asks), not an error.
    if (!(error instanceof Error && error.message === NO_SESSION)) console.error("Error getting access token:", error);
    throw new Error(error instanceof Error ? error.message : "Failed to get access token");
  }
}

/**
 * Determines if a Supabase user is newly created by comparing
 * their created_at and last_sign_in_at timestamps.
 * 
 * A user is considered new if the time difference between account creation
 * and last sign-in is less than 60 seconds (indicating first login).
 * 
 * @param user - Supabase User object containing created_at and last_sign_in_at
 * @returns true if the user was just created, false otherwise
 */
export function isUserNew(user: User): boolean {
  const createdAtMs = new Date(user.created_at).getTime();
  const lastSignInAtMs = user.last_sign_in_at 
    ? new Date(user.last_sign_in_at).getTime() 
    : createdAtMs;
  
  const timeDiff = Math.abs(createdAtMs - lastSignInAtMs);

  return timeDiff < 60000; // 60 seconds
}

