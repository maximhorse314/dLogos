import { config } from "../../config";
import { oauth1Parts, type OAuth1Credentials } from "./oauth1";
import { errorMessage } from "../../errorMessage";

/**
 * The X client. Every method answers ONE question the milestone state machine
 * cannot get wrong: was the request ISSUED?
 *
 * A post whose outcome we never learned may or may not be live on X, so it can
 * never be retried — that is what `milestone_posts.status = 'ambiguous'` records.
 * A request that was never issued definitely created nothing, so retrying it is
 * safe. The error classes below are that distinction, and nothing else in the
 * codebase is allowed to infer it from an error message.
 *
 *   PostingDisabledError  — a switch is off. Not sent.
 *   XRequestNotSentError  — signing, credentials, media fetch, pre-send. Not sent.
 *   XRequestRejectedError — sent, and X answered 4xx. It UNDERSTOOD and refused,
 *                           so no post exists: safe to retry.
 *   XIndeterminateError   — sent, outcome unknown (network, timeout, 5xx, or a
 *                           2xx we could not read an id out of). NEVER retry.
 */

const API_BASE = "https://api.twitter.com";
const UPLOAD_URL = "https://upload.twitter.com/1.1/media/upload.json";

export class PostingDisabledError extends Error {
  constructor(message = "X posting is disabled") {
    super(message);
    this.name = "PostingDisabledError";
  }
}

export class XRequestNotSentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XRequestNotSentError";
  }
}

export class XRequestRejectedError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "XRequestRejectedError";
  }
}

export class XIndeterminateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XIndeterminateError";
  }
}

/**
 * The ONE predicate the poster branches on. Default is deliberately FALSE: an
 * error type nobody classified is treated as not-sent, and the caller only ever
 * asks this question inside the send phase, where it wraps everything it does
 * not recognise as indeterminate itself.
 */
export function isIndeterminateXError(err: unknown): boolean {
  return err instanceof XIndeterminateError;
}

export interface XTweet {
  id: string;
  text: string;
}

export interface XPreparedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string | FormData;
  /** The exact string that was signed — asserted in tests, never used at runtime. */
  signatureBaseString: string;
  send(): Promise<Response>;
}

export interface XClientDeps {
  credentials?: Partial<OAuth1Credentials> | null;
  /** The env-level switch. Defaults to config.xPostingEnabled. */
  postingEnabled?: boolean;
  fetchImpl?: typeof fetch;
  /** Runs on a fully prepared request, BEFORE it is issued. A throw here is not-sent. */
  beforeSend?: (req: XPreparedRequest) => void | Promise<void>;
  /** The posting account's numeric id; null falls back to GET /2/users/me. */
  userId?: string | null;
}

export interface XClient {
  createTweet(input: { text: string; mediaIds?: string[] }): Promise<{ id: string }>;
  uploadMediaFromUrl(url: string): Promise<string>;
  resolveOwnUserId(): Promise<string>;
  listRecentTweets(userId: string, max?: number): Promise<XTweet[]>;
}

function requireCredentials(creds: Partial<OAuth1Credentials> | null | undefined): OAuth1Credentials {
  const { consumerKey, consumerSecret, accessToken, accessSecret } = creds ?? {};
  if (!consumerKey || !consumerSecret || !accessToken || !accessSecret) {
    throw new XRequestNotSentError(
      "X credentials are not configured (TWITTER_API_KEY / TWITTER_API_SECRET / TWITTER_ACCESS_TOKEN / TWITTER_ACCESS_SECRET)",
    );
  }
  return { consumerKey, consumerSecret, accessToken, accessSecret };
}

export function createXClient(deps: XClientDeps = {}): XClient {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const postingEnabled = deps.postingEnabled ?? config.xPostingEnabled;
  const credentials = deps.credentials ?? {
    consumerKey: config.twitterApiKey ?? "",
    consumerSecret: config.twitterApiSecret ?? "",
    accessToken: config.twitterAccessToken ?? "",
    accessSecret: config.twitterAccessSecret ?? "",
  };
  const configuredUserId = deps.userId === undefined ? config.twitterUserId : deps.userId;
  let cachedUserId: string | null = null;

  /** Signs and assembles, but does not send. Anything that throws here is not-sent. */
  function prepare(opts: {
    method: string;
    url: string;
    query?: Record<string, string>;
    json?: unknown;
    form?: FormData;
  }): XPreparedRequest {
    const creds = requireCredentials(credentials);
    const query = opts.query ?? {};
    // A multipart or JSON body contributes nothing to the base string (RFC 5849
    // §3.4.1.3.1); query params do, and forgetting them 401s every GET.
    const parts = oauth1Parts(creds, { method: opts.method, url: opts.url, params: query });
    const qs = Object.entries(query)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
    const fullUrl = qs ? `${opts.url}?${qs}` : opts.url;
    const headers: Record<string, string> = { Authorization: parts.header };
    let body: string | FormData | undefined;
    if (opts.form) {
      // Never set Content-Type by hand for multipart: fetch appends the boundary.
      body = opts.form;
    } else if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    }
    return {
      method: opts.method,
      url: fullUrl,
      headers,
      body,
      signatureBaseString: parts.baseString,
      send: () => fetchImpl(fullUrl, { method: opts.method, headers, body }),
    };
  }

  /**
   * Runs a prepared request and classifies every outcome. The `sent` flag is the
   * whole point: once send() has been entered we can no longer claim nothing
   * happened, so anything unrecognised past that line becomes indeterminate.
   */
  async function issue(req: XPreparedRequest, label: string): Promise<Response> {
    try {
      await deps.beforeSend?.(req);
    } catch (err) {
      throw new XRequestNotSentError(
        `${label}: abandoned before sending: ${errorMessage(err)}`,
      );
    }

    let res: Response;
    try {
      res = await req.send();
    } catch (err) {
      // A rejected fetch is a request that left this process and never answered.
      throw new XIndeterminateError(
        `${label}: request issued, no answer: ${errorMessage(err)}`,
      );
    }

    if (res.ok) return res;
    const detail = await res.text().catch(() => "");
    if (res.status >= 500) {
      throw new XIndeterminateError(`${label}: X returned ${res.status} (may have applied): ${detail.slice(0, 300)}`);
    }
    throw new XRequestRejectedError(`${label}: X rejected the request with ${res.status}: ${detail.slice(0, 300)}`, res.status);
  }

  async function readJson(res: Response, label: string): Promise<Record<string, unknown>> {
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch (err) {
      // A 2xx we cannot read is NOT a success: X likely accepted the write and we
      // simply do not know its id, which is exactly the ambiguous case.
      throw new XIndeterminateError(
        `${label}: X answered ${res.status} with a body we could not read: ${errorMessage(err)}`,
      );
    }
  }

  return {
    async createTweet({ text, mediaIds }) {
      if (!postingEnabled) throw new PostingDisabledError("X_POSTING_ENABLED is off; nothing was sent");
      const json: Record<string, unknown> = { text };
      if (mediaIds?.length) json.media = { media_ids: mediaIds };
      const req = prepare({ method: "POST", url: `${API_BASE}/2/tweets`, json });
      const res = await issue(req, "createTweet");
      const body = await readJson(res, "createTweet");
      const id = (body.data as { id?: unknown } | undefined)?.id;
      if (typeof id !== "string" || !id) {
        throw new XIndeterminateError("createTweet: X answered 2xx without a tweet id");
      }
      return { id };
    },

    async uploadMediaFromUrl(url) {
      if (!postingEnabled) throw new PostingDisabledError("X_POSTING_ENABLED is off; nothing was sent");
      // The card is OUR hosted image, fetched unsigned. Failing here means the
      // tweet was never attempted, so it is a not-sent failure of the whole post.
      let bytes: ArrayBuffer;
      let contentType = "image/png";
      try {
        const res = await fetchImpl(url);
        if (!res.ok) throw new Error(`card fetch returned ${res.status}`);
        contentType = res.headers.get("content-type") ?? contentType;
        bytes = await res.arrayBuffer();
      } catch (err) {
        throw new XRequestNotSentError(
          `uploadMedia: could not read the card at ${url}: ${errorMessage(err)}`,
        );
      }

      const form = new FormData();
      form.append("media", new Blob([bytes], { type: contentType }), "card.png");
      const req = prepare({ method: "POST", url: UPLOAD_URL, form });
      const res = await issue(req, "uploadMedia");
      const body = await readJson(res, "uploadMedia");
      const mediaId = body.media_id_string;
      if (typeof mediaId !== "string" || !mediaId) {
        throw new XRequestNotSentError("uploadMedia: X answered without a media_id_string");
      }
      return mediaId;
    },

    async resolveOwnUserId() {
      if (configuredUserId) return configuredUserId;
      if (cachedUserId) return cachedUserId;
      const req = prepare({ method: "GET", url: `${API_BASE}/2/users/me` });
      const res = await issue(req, "resolveOwnUserId");
      const body = await readJson(res, "resolveOwnUserId");
      const id = (body.data as { id?: unknown } | undefined)?.id;
      if (typeof id !== "string" || !id) {
        throw new XRequestNotSentError("resolveOwnUserId: /2/users/me answered without an id");
      }
      cachedUserId = id;
      return id;
    },

    async listRecentTweets(userId, max = 100) {
      const clamped = Math.min(Math.max(Math.trunc(max) || 100, 5), 100);
      const req = prepare({
        method: "GET",
        url: `${API_BASE}/2/users/${encodeURIComponent(userId)}/tweets`,
        query: { max_results: String(clamped), "tweet.fields": "text" },
      });
      const res = await issue(req, "listRecentTweets");
      const body = await readJson(res, "listRecentTweets");
      const rows = Array.isArray(body.data) ? body.data : [];
      return rows
        .map((row) => row as { id?: unknown; text?: unknown })
        .filter((row): row is { id: string; text: string } =>
          typeof row.id === "string" && typeof row.text === "string")
        .map((row) => ({ id: row.id, text: row.text }));
    },
  };
}
