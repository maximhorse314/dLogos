import { config } from "../../config";
import { makeTimeoutFetch } from "../timeoutFetch";
import type { AttioDeps } from "./types";

// Hard ceiling on a single Attio API request. Creating a list / record / entry is a
// quick write; anything past this is a hung connection, so we abort.
const ATTIO_REQUEST_TIMEOUT_MS = 30_000;

/** True only when an Attio API key is configured. */
export function isAttioConfigured(): boolean {
  return Boolean(config.attioApiKey);
}

/**
 * Build the authorized request surface. Fail-closed (mirrors getResendClient): throws if
 * unconfigured. Every call is Bearer-authed against api.attio.com. Errors are sanitized to
 * the status code only — the response body can echo our request payload and must not surface.
 */
export function getAttioClient(): AttioDeps {
  const { attioApiKey, attioApiUrl } = config;
  if (!attioApiKey) {
    throw new Error("Attio not configured: set ATTIO_API_KEY");
  }
  const base = attioApiUrl.replace(/\/$/, "");
  const doFetch = makeTimeoutFetch(ATTIO_REQUEST_TIMEOUT_MS);

  return {
    async request<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
      const res = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          authorization: `Bearer ${attioApiKey}`,
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (!res.ok) {
        throw new Error(`Attio API ${init.method} ${path} failed: ${res.status}`);
      }
      return (await res.json()) as T;
    },
  };
}
