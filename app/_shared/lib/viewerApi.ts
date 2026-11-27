import { cookies, headers } from "next/headers";
import { readServerIdentity, type ServerIdentity } from "@/utils/serverIdentity";
import { INTERNAL_API_USER_AGENT } from "@/constants";
import { signIdentityToken } from "@/services/auth";

/**
 * Server Actions call the SAME `/api/v2/*` route the Pages route's hooks call —
 * one write path, one set of rules (validation, rate limits, analytics side
 * effects, Resend events). Two things differ from a browser call:
 *
 * - **Identity** comes from the verified `dlogos_user` cookie, and is presented
 *   to the route as a short-lived server token carrying the cookie's profile id
 *   (and its email), which `getAllAuthUserProfileId` resolves by id. No client
 *   input is trusted for who the viewer is.
 * - **Bot/origin checks**: the request carries the page's own origin and the
 *   internal UA, the escape hatch server-to-server calls already use.
 *
 * Server Actions only (it reads the request); a render's anonymous call goes
 * through `ownApi.ts`.
 */

export async function currentViewer(): Promise<ServerIdentity | null> {
  return readServerIdentity({ headers: { cookie: (await cookies()).toString() } });
}

async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : "https://dlogos.xyz";
}

/** The route resolves the viewer by `profile_id` (utils/authServer.ts), never by the address alone. */
function viewerToken(viewer: ServerIdentity): string {
  return signIdentityToken(viewer, 120);
}

export interface ApiResult<T = any> {
  ok: boolean;
  status: number;
  body: { success?: boolean; data?: T; message?: string; error?: string } | null;
}

export async function callOwnApi<T = any>(
  path: string,
  { method = "POST", body, asViewer = true }: { method?: string; body?: unknown; asViewer?: boolean } = {},
): Promise<ApiResult<T>> {
  const origin = await requestOrigin();
  const viewer = asViewer ? await currentViewer() : null;
  const res = await fetch(`${origin}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": INTERNAL_API_USER_AGENT,
      Origin: origin,
      ...(viewer ? { Authorization: `Bearer ${viewerToken(viewer)}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body: json };
}
