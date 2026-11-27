import { config } from "../../config";
import { makeTimeoutFetch } from "../timeoutFetch";
import type { AirtableDeps } from "./types";

const AIRTABLE_REQUEST_TIMEOUT_MS = 30_000;

/** True only when both the personal access token and a base id are configured. */
export function isAirtableConfigured(): boolean {
  return Boolean(config.airtableAccessToken && config.airtableBaseId);
}

/**
 * Build the authorized request surface. Fail-closed (mirrors getResendClient): throws if
 * unconfigured. The base id is baked into the base URL, so surface paths are just
 * /{table}/{recordId}. Errors are sanitized to the status code only.
 */
export function getAirtableClient(): AirtableDeps {
  const { airtableAccessToken, airtableBaseId, airtableApiUrl } = config;
  if (!airtableAccessToken || !airtableBaseId) {
    throw new Error("Airtable not configured: set AIRTABLE_ACCESS_TOKEN and AIRTABLE_BASE_ID");
  }
  const base = `${airtableApiUrl.replace(/\/$/, "")}/${airtableBaseId}`;
  const doFetch = makeTimeoutFetch(AIRTABLE_REQUEST_TIMEOUT_MS);

  return {
    async request<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
      const res = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          authorization: `Bearer ${airtableAccessToken}`,
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (!res.ok) {
        throw new Error(`Airtable API ${init.method} ${path} failed: ${res.status}`);
      }
      return (await res.json()) as T;
    },
  };
}
