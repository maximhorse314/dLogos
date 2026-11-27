/**
 * Shared fetch helper for episode API routes.
 *
 * Attaches Authorization: Bearer <token> using getFEAccessToken() (the
 * canonical auth helper in this codebase) and unwraps the standard
 * { success, error, data } envelope used by all /api/v2/* routes.
 *
 * NOTE: getFEAccessToken() throws when there is no active session — only
 * call episodeApiFetch from contexts gated on signed-in state (null SWR
 * key when logged out), or catch the "Authentication required" error.
 */
import { getFEAccessToken } from "@/utils/auth";

async function unwrapEnvelope<T>(res: Response): Promise<T> {
  if (!res.ok) {
    // Gateway/proxy errors may carry non-JSON bodies — don't let res.json()
    // surface as an opaque SyntaxError.
    let message = `Request failed: ${res.status}`;
    try {
      const j = await res.json();
      message = j.error || message;
    } catch {
      // non-JSON error body; keep the status-based message
    }
    throw new Error(message);
  }
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Request failed");
  return json.data as T;
}

export async function episodeApiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const accessToken = await getFEAccessToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
  return unwrapEnvelope<T>(res);
}

/** Public (no-auth) variant for GET endpoints that don't require login. */
export async function episodePublicFetch<T>(url: string): Promise<T> {
  const res = await fetch(url);
  return unwrapEnvelope<T>(res);
}
