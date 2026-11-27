import { config } from "../../config";
import { makeTimeoutFetch } from "../timeoutFetch";
import type { PosthogDeps } from "./types";

// Hard ceiling on a single PostHog API request. Creating an insight/dashboard is a
// quick metadata write; anything past this window is a hung connection, so we abort
// rather than let a caller (later, a background job) hang on its queue slot.
const POSTHOG_REQUEST_TIMEOUT_MS = 30_000;

/** True only when both the personal API key and a target project are configured. */
export function isPosthogConfigured(): boolean {
  return Boolean(config.posthogApiKey && config.posthogProjectId);
}

/**
 * Build the authorized request surface. Fail-closed (mirrors getResendClient): throws
 * if unconfigured. Every call is Bearer-authed and prefixed with the environment path
 * (the project id doubles as :environment_id). Errors are sanitized to the status code
 * only — the response body can echo our request payload and must never surface.
 */
export function getPosthogClient(): PosthogDeps {
  const { posthogApiKey, posthogProjectId, posthogHost } = config;
  if (!posthogApiKey || !posthogProjectId) {
    throw new Error(
      "PostHog not configured: set POSTHOG_SERVICE_KEY and POSTHOG_PROJECT_ID"
    );
  }
  const base = `${posthogHost.replace(/\/$/, "")}/api/environments/${posthogProjectId}`;
  const doFetch = makeTimeoutFetch(POSTHOG_REQUEST_TIMEOUT_MS);

  return {
    async request<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
      const res = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          authorization: `Bearer ${posthogApiKey}`,
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (!res.ok) {
        throw new Error(`PostHog API ${init.method} ${path} failed: ${res.status}`);
      }
      return (await res.json()) as T;
    },
  };
}
