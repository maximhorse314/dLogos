/**
 * THE ONE bearer-token + envelope-unwrapping PAIR every pledge surface fetches through.
 *
 * P4 shipped this as `useAuthedSwr.ts` with a note saying `hooks/usePledges.ts` kept private copies
 * of both functions, that they were the same code, and that they should be collapsed "when the
 * boundary lifts rather than letting a third copy appear". P5-R1(b) is that boundary lifting: the
 * copies are gone, both call sites import from here, and the file is renamed because there is no
 * SWR left in it.
 *
 * WHAT MOVED WITH THEM. `hooks/usePledges.ts` imported `getFEAccessToken` STATICALLY at module
 * scope. That import pulls in `services/frontendAuthService`, which constructs a Supabase client at
 * module scope, so merely importing the pledges hooks constructed that client — and it throws
 * "supabaseUrl is required" wherever the env is absent, which is every test that renders a pledge
 * surface without mocking it. Reading it lazily here fixes that for every consumer at once.
 *
 * `@/utils/auth` IS IMPORTED INSIDE THE EFFECT AND MUST STAY THAT WAY, for exactly that reason. The
 * token is needed when the effect runs, never at import, so nothing is gained by loading it earlier.
 */

/**
 * The token is part of the QUERY KEY, not just the request. `lib/queryKeys.ts`'s pledge factories
 * take it for the reason recorded there: it is the identity the response is scoped to, so caching
 * without it lets two accounts in one browser session read each other's pledges.
 */
export type AuthedKey = [string, string];

/**
 * One throw site for every pledge read and write.
 *
 * THE ENVELOPE'S `message` COMES FIRST and its stable `error` code second, because these helpers
 * back surfaces a fan and an operator both read: "pledge_charging_disabled" tells neither of them
 * what to do. The code stays reachable on the Error for branching and logs, which the admin release
 * tools rely on.
 */
export async function fetchAuthedJson<T>([url, accessToken]: AuthedKey): Promise<T> {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    const failure = new Error(
      result.message || result.error || `Request failed with status ${response.status}`
    );
    (failure as Error & { code?: string }).code = result.error;
    throw failure;
  }
  return result.data as T;
}

/** The same unwrapping for a request whose headers the caller composes (a write with a body). */
export async function fetchJsonEnvelope<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = await response.json();
  if (!response.ok || !result.success) {
    const failure = new Error(
      result.message || result.error || `Request failed with status ${response.status}`
    );
    (failure as Error & { code?: string }).code = result.error;
    throw failure;
  }
  return result.data as T;
}

/** A bearer-authorized write. The one place a pledge mutation's headers are composed. */
export async function postAuthedJson<T>(
  url: string,
  accessToken: string,
  body?: unknown
): Promise<T> {
  return fetchJsonEnvelope<T>(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** The same request with a different verb, for the admin settings routes that upsert one row. */
export async function putAuthedJson<T>(
  url: string,
  accessToken: string,
  body?: unknown
): Promise<T> {
  return fetchJsonEnvelope<T>(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** The same request as a DELETE, for removing one admin-owned row. */
export async function deleteAuthedJson<T>(
  url: string,
  accessToken: string,
  body?: unknown
): Promise<T> {
  return fetchJsonEnvelope<T>(url, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/**
 * A bearer-authorized pledge WRITE that resolves the token itself (F12).
 *
 * Three write surfaces — the renewal panel's submit, the card-replacement prepare and the retry prepare
 * — each hand-rolled `fetch` with their own header composition and their own envelope unwrapping, so
 * the app had four ways to make one request and only one of them was the policed one. Each also caught
 * its own token-resolution failure, separately and silently.
 *
 * THE TOKEN RESOLUTION LIVES IN HERE rather than at the call sites, which is what lets a component that
 * submits once, long after mount, get a fresh token without holding one in state. `@/utils/auth` is
 * imported lazily for the reason this module's docblock gives.
 *
 * A write with NO token is still attempted, deliberately: `withApiSecurity` also accepts a session
 * cookie, so refusing here would break a caller the server would have served.
 */
export async function postPledgeWrite<T>(url: string, body?: unknown): Promise<T> {
  const { getFEAccessToken } = await import("@/utils/auth");
  const accessToken = await getFEAccessToken().catch(() => null);

  return fetchJsonEnvelope<T>(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
