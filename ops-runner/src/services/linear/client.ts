import { LinearClient } from "@linear/sdk";
import { config } from "../../config";
import type { LinearDeps } from "./types";

/** True only when a Linear API key is configured. */
export function isLinearConfigured(): boolean {
  return Boolean(config.linearApiKey);
}

/**
 * Build the injected Linear surface. Fail-closed (mirrors getResendClient): throws if
 * unconfigured. The SDK owns the transport + auth header (personal keys go in
 * Authorization with no Bearer prefix — handled internally).
 */
export function getLinearClient(): LinearDeps {
  if (!config.linearApiKey) {
    throw new Error("Linear not configured: set LINEAR_API_KEY");
  }
  return { linear: new LinearClient({ apiKey: config.linearApiKey }) };
}
