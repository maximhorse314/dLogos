import { frontendAuthService } from "@/services/frontendAuthService";
import { xIdentityOf } from "./xIdentity";

/**
 * The browser half of a claim: start Sign in with X and read the session it leaves; the
 * page hands its token to the claim action (`app/(standalone)/c/_lib/actions.ts`), which
 * re-reads the X identity on the server. The handle read here only decides what the page shows.
 */

export class CatalystClaimError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CatalystClaimError";
  }
}

/** The signed-in Supabase session's token and X handle, or null without one. */
export async function readXSession(): Promise<{ accessToken: string; handle: string | null } | null> {
  const { data } = await frontendAuthService.getSession();
  const session = data?.session;
  if (!session?.access_token) return null;
  return { accessToken: session.access_token, handle: xIdentityOf(session.user)?.handle ?? null };
}

/**
 * Leaves for X's sign-in and comes back to `returnPath` through the site's X callback,
 * which signs the person in (and folds the scraped profile into their account).
 */
export async function startXClaim(returnPath: string): Promise<void> {
  await leaveForX(returnPath, "signin-with-x-callback");
}

/**
 * Leaves for X and comes back to `returnPath` through the settings' "connect X" callback
 * (`/auth/link-x-callback`), which links the X account to the signed-in profile
 * (`PUT /api/v2/profiles`, folding the catalyst's reserved profile into it).
 */
export async function startXLink(returnPath: string): Promise<void> {
  await leaveForX(returnPath, "link-x-callback");
}

async function leaveForX(returnPath: string, callback: "signin-with-x-callback" | "link-x-callback"): Promise<void> {
  localStorage.setItem("returnTo", returnPath);
  const { error } = await frontendAuthService.getClient().auth.signInWithOAuth({
    provider: "twitter",
    options: { redirectTo: `${window.location.origin}/auth/${callback}` },
  });
  if (error) throw new CatalystClaimError("x_sign_in_failed", "We couldn't reach X. Please try again.");
}
