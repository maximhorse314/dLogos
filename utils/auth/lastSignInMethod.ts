/**
 * Which way the visitor signed in last time, so the sign-in sheet can point
 * at it instead of making them remember.
 *
 * Written at ONE place — the success branch of useAuth's authenticate() —
 * because that is the only point that knows both that the sign-in worked and
 * which method did it. Every path reaches it: email OTP goes through
 * useOtpVerification -> authenticate(DEEP_LOGIN_EMAIL), and the X / Google
 * callbacks call authenticate() with their own action once the provider hands
 * the session back. Recording at the BUTTON instead would record intent, so
 * abandoning the provider's own screen would leave us claiming a sign-in that
 * never happened.
 *
 * It deliberately survives sign-out — a hint for a returning visitor is the
 * whole point — and stores no identity, only the method and when.
 */

const STORAGE_KEY = "dlogos_last_signin_method";

/** After this the hint is stale enough to be noise rather than help. */
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export type SignInMethod = "email" | "x" | "google" | "wallet";

const KNOWN_METHODS: readonly SignInMethod[] = ["email", "x", "google", "wallet"];

/**
 * Maps an auth action to the method a person would recognise. Returns null for
 * actions that are not a sign-in (adding an email or a wallet to an account
 * someone is already signed into), so those never overwrite a real answer.
 */
export function methodForAuthAction(action: string): SignInMethod | null {
  switch (action) {
    case "deep_login_email":
    case "shallow_login_email":
      return "email";
    case "deep_login_x":
    case "shallow_to_deep_x":
      return "x";
    case "deep_login_google":
      return "google";
    case "deep_login_wallet":
      return "wallet";
    default:
      return null;
  }
}

export function rememberSignInMethod(action: string): void {
  const method = methodForAuthAction(action);
  if (!method) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ method, at: Date.now() }));
  } catch {
    // Private mode / quota. A missing hint is not worth failing a sign-in over.
  }
}

/**
 * Reads the stored method, or null when there is none, it is unreadable, it is
 * not one we know, or it has aged out. Call it from an effect, never during
 * render: the answer only exists on the client, and a prerendered page that
 * rendered it would ship one visitor's hint to everyone (and mismatch on
 * hydration).
 */
export function getLastSignInMethod(): SignInMethod | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { method, at } = parsed as { method?: unknown; at?: unknown };
    if (!KNOWN_METHODS.includes(method as SignInMethod)) return null;
    if (typeof at !== "number" || !Number.isFinite(at)) return null;
    if (Date.now() - at > MAX_AGE_MS) return null;
    return method as SignInMethod;
  } catch {
    return null;
  }
}
