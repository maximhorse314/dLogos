// components/admin/hub/data/hubFetch.ts
//
// The one door the live hub sources go through. Two jobs, and the second is why
// it exists rather than each call site doing its own fetch:
//
// 1. AUTH. Every /api/v2/admin/hub route is behind `requireAdmin`, which reads a
//    bearer token. `getFEAccessToken` is the canonical way to get one, and it
//    THROWS when there is no session — the hub is only ever mounted for a signed-in
//    admin, so that throw is the honest answer rather than a silent 401.
//
// 2. THE ENVELOPE, unwrapped in ONE place. Every route answers
//    `{success, data, message, error}` and writes `message` for a person. So a
//    failure here rejects with THAT sentence, and the section's toast can show
//    what actually went wrong instead of a status code. `error` is the developer
//    half and never reaches a user.
//
// A response we could not read at all (a proxy's HTML error page, a dropped
// connection) is reported as unreachable, never as an empty result: an empty
// gallery and a failed read look identical on screen, and only one of them is
// true.

import { getFEAccessToken } from "@/utils/auth";

export const HUB_FETCH_FAILED = "That did not go through.";
export const HUB_FETCH_UNREACHABLE = "Could not reach the server. Check your connection and try again.";
/**
 * THE TWO AUTH ANSWERS, SPELLED OUT HERE because the routes cannot spell them.
 * The admin gate replies `errorResponse("Authentication required")`, which puts
 * that string in the DEVELOPER half of the envelope and leaves `message` empty —
 * so without these a dead session reached the admin as "That did not go through."
 * on every panel at once, which reads as an outage and sends people to check the
 * database. The fix belongs to the caller: it is the only layer that knows the
 * whole hub is admin-only, so a 401 here can only mean the session.
 */
export const HUB_SESSION_EXPIRED = "Your session has expired. Sign out and sign in again.";
export const HUB_NOT_ADMIN = "This account is not an admin. Sign in with a dLogos address.";

interface Envelope<T> {
  success?: boolean;
  data?: T | null;
  message?: string;
  error?: string | null;
}

export interface HubEnvelope<T> {
  data: T;
  /**
   * The route's own user-facing sentence, kept rather than dropped. On the
   * WRITE routes it carries the whole outcome: "Queued as a test. Nothing goes
   * to X." and "Queued a new post. The first one's outcome is still unknown, so
   * this may end up as a second post." are answers a generic "Saved." would
   * throw away. Null when a route wrote none.
   */
  message: string | null;
}

async function request<T>(path: string, init: RequestInit | undefined, token: string | null): Promise<HubEnvelope<T>> {
  // A multipart body carries its own boundary in the content-type the browser
  // generates; setting a JSON one here would make the route unable to parse it.
  const isForm = typeof FormData !== "undefined" && init?.body instanceof FormData;

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        ...(isForm ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error(HUB_FETCH_UNREACHABLE);
  }

  let json: Envelope<T> | null;
  try {
    json = (await res.json()) as Envelope<T>;
  } catch {
    throw new Error(HUB_FETCH_UNREACHABLE);
  }
  if (!json || typeof json !== "object") throw new Error(HUB_FETCH_UNREACHABLE);
  if (!res.ok || json.success === false) {
    if (res.status === 401) throw new Error(HUB_SESSION_EXPIRED);
    // The hub gate writes its own sentence for a manager outside their podcast; the admin-only gate writes none.
    if (res.status === 403) throw new Error(json.message || HUB_NOT_ADMIN);
    throw new Error(json.message ?? HUB_FETCH_FAILED);
  }
  return { data: json.data as T, message: typeof json.message === "string" && json.message ? json.message : null };
}

/** Admin routes: bearer token attached. */
export async function hubFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return (await hubFetchEnvelope<T>(path, init)).data;
}

/**
 * The same call, keeping the route's sentence. Used by the write paths, whose
 * outcome IS the message.
 */
export async function hubFetchEnvelope<T>(path: string, init?: RequestInit): Promise<HubEnvelope<T>> {
  // `getFEAccessToken` throws its own developer sentence when there is no
  // session. That is the SAME condition a 401 reports, so it is answered with the
  // same sentence rather than two different ones for one cause.
  let token: string;
  try {
    token = await getFEAccessToken();
  } catch {
    throw new Error(HUB_SESSION_EXPIRED);
  }
  return request<T>(path, init, token);
}

/**
 * The three SEARCH endpoints the hub reads are `withPublicReadApi`, so they take
 * no token — asking `getFEAccessToken` for one would add a failure mode the call
 * does not have.
 */
export async function hubPublicFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return (await request<T>(path, init, null)).data;
}

/**
 * The same door for a Server Action (the hub on App Router pages, `app/_shared/admin/hubActions.ts`):
 * the action is handed the admin's access token and answers the envelope, whose codes map to the
 * same sentences a route's status does.
 */
export async function hubAction<T>(call: (accessToken: string) => Promise<Envelope<T>>): Promise<HubEnvelope<T>> {
  let token: string;
  try {
    token = await getFEAccessToken();
  } catch {
    throw new Error(HUB_SESSION_EXPIRED);
  }
  let json: Envelope<T>;
  try {
    json = await call(token);
  } catch {
    throw new Error(HUB_FETCH_UNREACHABLE);
  }
  if (!json || typeof json !== "object") throw new Error(HUB_FETCH_UNREACHABLE);
  if (json.success === false) {
    if (json.error === "authentication_required" || json.error === "sign_in") throw new Error(HUB_SESSION_EXPIRED);
    if (json.error === "forbidden") throw new Error(json.message || HUB_NOT_ADMIN);
    throw new Error(json.message ?? HUB_FETCH_FAILED);
  }
  return { data: json.data as T, message: typeof json.message === "string" && json.message ? json.message : null };
}
