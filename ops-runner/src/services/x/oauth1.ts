import { createHmac, randomBytes } from "crypto";

/**
 * OAuth 1.0a (HMAC-SHA1) request signing for X, ported onto node `crypto` from the
 * Edge Function `supabase/functions/podcast-nomination-votes-notifier` — which was
 * DELETED in phase 3b once 20260820100002 dropped its trigger. Git history holds the
 * original if the differences below ever need re-checking.
 *
 * Two things the port fixes rather than copies:
 *
 *   · The Edge Function signs ONLY the oauth_* set, which is correct exactly
 *     when there are no query parameters and the body is JSON. The reconcile
 *     read is `GET /2/users/:id/tweets?max_results=…&tweet.fields=text`, and
 *     RFC 5849 §3.4.1.3 puts query parameters in the signature base. Signing
 *     without them yields a 401 that reads like a bad key.
 *   · Sorting is by the ENCODED key and then the encoded value (§3.4.1.3.2),
 *     not by the raw key, so two params sharing a name still order stably.
 */

export interface OAuth1Credentials {
  consumerKey: string;
  consumerSecret: string;
  accessToken: string;
  accessSecret: string;
}

export interface OAuth1SignInput {
  method: string;
  /** The request URL WITHOUT its query string — query params belong in `params`. */
  url: string;
  /**
   * Every parameter that must be signed: query params, plus form-encoded body
   * params. A JSON or multipart body contributes nothing (§3.4.1.3.1).
   */
  params?: Record<string, string>;
  /** Injectable so a test can pin a published vector. */
  nonce?: string;
  timestamp?: string;
}

/**
 * §3.6 percent-encoding: everything outside the unreserved set is encoded.
 * `encodeURIComponent` leaves `!*'()` alone, which is the whole reason this
 * helper exists.
 */
export function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!*'()]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** §3.4.1: METHOD & encoded-url & encoded-normalized-params. */
export function signatureBaseString(
  method: string,
  url: string,
  params: Record<string, string>,
): string {
  const normalized = Object.entries(params)
    .map(([k, v]) => [percentEncode(k), percentEncode(v)] as const)
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return [method.toUpperCase(), percentEncode(url), percentEncode(normalized)].join("&");
}

export interface OAuth1Parts {
  baseString: string;
  signature: string;
  /** The oauth_* set including oauth_signature — what the header is built from. */
  oauthParams: Record<string, string>;
  header: string;
}

export function oauth1Parts(creds: OAuth1Credentials, input: OAuth1SignInput): OAuth1Parts {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: creds.consumerKey,
    oauth_nonce: input.nonce ?? randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: input.timestamp ?? Math.floor(Date.now() / 1000).toString(),
    oauth_token: creds.accessToken,
    oauth_version: "1.0",
  };
  const baseString = signatureBaseString(input.method, input.url, {
    ...(input.params ?? {}),
    ...oauthParams,
  });
  const signingKey = `${percentEncode(creds.consumerSecret)}&${percentEncode(creds.accessSecret)}`;
  const signature = createHmac("sha1", signingKey).update(baseString, "utf8").digest("base64");
  const signed: Record<string, string> = { ...oauthParams, oauth_signature: signature };
  const header =
    "OAuth " +
    Object.keys(signed)
      .sort()
      .map((k) => `${percentEncode(k)}="${percentEncode(signed[k])}"`)
      .join(", ");
  return { baseString, signature, oauthParams: signed, header };
}

export function oauth1Header(creds: OAuth1Credentials, input: OAuth1SignInput): string {
  return oauth1Parts(creds, input).header;
}
