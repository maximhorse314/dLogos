/**
 * Unified Slack notification entry point.
 *
 * STATUS: Scaffolding — currently NOT called from any production flow.
 * Slack notifications are still handled by the legacy paths (Postgres
 * trigger → edge function → incoming webhook for vote/signature events,
 * inline `fetch(SLACK_*_WEBHOOK)` calls in feedback / suggestion routes).
 *
 * This module exists so a single import — `sendSlack({ channel, text, blocks })`
 * paired with a formatter from `utils/slackFormatters/` — can replace each
 * legacy caller incrementally. New Slack notifications should prefer this
 * path; existing ones can migrate one at a time.
 *
 * Setup: requires `SLACK_BOT_TOKEN` (xoxb-...) with `chat:write` scope, and
 * the bot must be invited to each channel it posts to. Without the token,
 * `sendSlack` no-ops with a warning so dev/preview environments stay quiet.
 */
import type { SlackBlock } from "@/utils/slackFormatters/primitives";

export type SlackMessage = {
  /** Channel name like "#podcast-votes-and-nominations" or a Channel registry value. */
  channel: string;
  /** Required by Slack — fallback shown in notifications and where blocks can't render. */
  text: string;
  blocks?: SlackBlock[];
};

const SLACK_API_URL = "https://slack.com/api/chat.postMessage";

/**
 * Post a message to Slack via chat.postMessage.
 *
 * Never throws. If SLACK_BOT_TOKEN is unset (e.g. local dev without secrets),
 * logs a warning and no-ops. Network failures and Slack ok:false responses
 * are logged via console.error and swallowed — callers fire-and-forget so
 * a Slack outage cannot break the user-facing flow.
 */
export async function sendSlack(msg: SlackMessage): Promise<void> {
  const token = process.env.SLACK_BOT_TOKEN;

  if (!token) {
    console.warn(
      `[slack] SLACK_BOT_TOKEN not set; skipping post to ${msg.channel}`
    );
    return;
  }

  try {
    const response = await fetch(SLACK_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        channel: msg.channel,
        text: msg.text,
        ...(msg.blocks ? { blocks: msg.blocks } : {}),
      }),
    });

    const body = (await response.json()) as { ok: boolean; error?: string };
    if (!body.ok) {
      console.error(
        `[slack] chat.postMessage to ${msg.channel} failed: ${
          body.error ?? "unknown"
        }`
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[slack] chat.postMessage to ${msg.channel} threw: ${message}`);
  }
}
