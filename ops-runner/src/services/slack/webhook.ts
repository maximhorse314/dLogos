import { config } from "../../config";
import { log } from "../../log";

export interface SlackWebhookMessage {
  text: string;
  channel?: string;
}

/**
 * Legacy incoming-webhook post (fixed channel baked into the webhook URL). Kept for
 * back-compat; for a dynamically-created campaign channel use the bot postMessage,
 * which can target any channel by id.
 */
export async function postWebhookMessage(msg: SlackWebhookMessage): Promise<void> {
  if (!config.slackWebhookUrl) {
    throw new Error("Slack not configured: set SLACK_WEBHOOK_URL");
  }
  const res = await fetch(config.slackWebhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: msg.text, channel: msg.channel }),
  });
  if (!res.ok) {
    throw new Error(`Slack webhook post failed: ${res.status}`);
  }
  log.info("slack webhook message posted", { channel: msg.channel ?? null });
}
