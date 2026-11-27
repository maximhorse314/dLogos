import { WebClient } from "@slack/web-api";
import { config } from "../../config";
import type { SlackDeps } from "./types";

/** True only when a Slack bot token is configured. */
export function isSlackConfigured(): boolean {
  return Boolean(config.slackBotToken);
}

/**
 * Build the injected Slack surface. Fail-closed (mirrors getResendClient): throws if
 * unconfigured. The WebClient owns transport + auth and rejects on ok:false.
 */
export function getSlackClient(): SlackDeps {
  if (!config.slackBotToken) {
    throw new Error("Slack not configured: set CAMPAIGN_OPS_SLACK_BOT_TOKEN");
  }
  return { web: new WebClient(config.slackBotToken) };
}
