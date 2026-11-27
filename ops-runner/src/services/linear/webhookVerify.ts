// Verifies + parses an inbound Linear webhook request. Isolated from the rest of
// services/linear (which is all outbound GraphQL calls via @linear/sdk's main client)
// because webhook verification is pure crypto over the raw request body — it comes from
// @linear/sdk's separate `/webhooks` subpath export, not the LinearClient surface.

import { LinearWebhookClient } from "@linear/sdk/webhooks";
import { config } from "../../config";

export function isLinearWebhookConfigured(): boolean {
  return Boolean(config.linearWebhookSecret);
}

/** The subset of a Linear webhook payload this codebase reads. Loosely typed rather than
 *  importing the SDK's generated (and heavily obfuscated-by-minification) payload union —
 *  this is the stable, documented shape of an entity webhook event. */
export interface LinearWebhookPayload {
  type: string;
  action: string;
  data: {
    id: string;
    completedAt?: string | null;
    projectMilestoneId?: string | null;
  };
}

/**
 * Verifies the signature and returns the parsed payload — throws on an invalid signature
 * or timestamp (see @linear/sdk's LinearWebhookClient.parseData), never on unconfigured
 * (call isLinearWebhookConfigured first; this throws a clearer message either way).
 */
export function parseLinearWebhookPayload(
  rawBody: Buffer,
  signature: string,
  timestamp?: string,
): LinearWebhookPayload {
  if (!config.linearWebhookSecret) {
    throw new Error("Linear webhook not configured: set LINEAR_WEBHOOK_SECRET");
  }
  const client = new LinearWebhookClient(config.linearWebhookSecret);
  return client.parseData(rawBody, signature, timestamp) as unknown as LinearWebhookPayload;
}
