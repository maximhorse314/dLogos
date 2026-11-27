/* eslint-disable */
/**
 * Airtable Automation "Run a script" action — "Lite milestone complete, notify #campaigns"
 *
 * Runs SERVER-SIDE inside a "When Lifecycle changes to Promotion Pending" automation (not
 * the browser), same pattern as ./activate-nomination.js. It does two things and nothing
 * else: (1) asks ops-runner for the promotion-review stats text, (2) posts that text
 * straight to Slack. It contains ZERO business logic of its own — all stat-gathering and
 * message formatting lives in ops-runner (POST /campaigns/promotion-review), so this
 * script can't drift from what that endpoint actually computes.
 *
 * NOT part of any build. Tracked here for version control; paste it into the
 * automation's "Run a script" action. See ./README.md for the full Airtable setup,
 * including how the Approve/Reject buttons work (Slack Workflow Builder Link Triggers +
 * Airtable's own "Update record" step — no code, no server of ours involved in the click).
 *
 * SECURITY NOTE: all three secrets are read via input.secret() (Airtable's Secrets tab),
 * so they're redacted from logs and hidden from editors without secret access. Rotate on
 * personnel change, same as activate-nomination.js.
 */

//   Input variables: recordId → the trigger record's Record (ID)
//   Secrets:         workerApiKey        = ops-runner WORKER_API_KEY
//                    opsRunnerUrl        = ops-runner droplet base URL (no path)
//                    slackBotToken       = the Campaign OPS Slack app's bot token (xoxb-...)
//                    campaignsChannelId  = the #campaigns channel id (not its name — names can change)
const { recordId } = input.config();
const workerApiKey = input.secret("workerApiKey");
const opsRunnerUrl = input.secret("opsRunnerUrl");
const slackBotToken = input.secret("slackBotToken");
const campaignsChannelId = input.secret("campaignsChannelId");

if (!recordId) {
  throw new Error("No recordId — map the trigger's Record (ID) to an input variable named 'recordId'.");
}
if (!workerApiKey || !opsRunnerUrl) {
  throw new Error("Missing workerApiKey/opsRunnerUrl secrets — see ./README.md.");
}
if (!slackBotToken || !campaignsChannelId) {
  throw new Error("Missing slackBotToken/campaignsChannelId secrets — see ./README.md.");
}

const base = String(opsRunnerUrl).replace(/\/$/, "");
const statsRes = await fetch(`${base}/campaigns/promotion-review`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": workerApiKey,
  },
  body: JSON.stringify({ recordId }),
});

let statsJson = {};
try {
  statsJson = await statsRes.json();
} catch {}

if (!statsRes.ok || statsJson.success === false) {
  throw new Error(`Promotion review stats failed (HTTP ${statsRes.status}): ${statsJson.error || "no detail"}`);
}

const message = statsJson.data && statsJson.data.message;
if (!message) {
  throw new Error("Promotion review stats response had no message — check ops-runner logs.");
}

const slackRes = await fetch("https://slack.com/api/chat.postMessage", {
  method: "POST",
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    Authorization: `Bearer ${slackBotToken}`,
  },
  body: JSON.stringify({ channel: campaignsChannelId, text: message }),
});
const slackJson = await slackRes.json();
if (!slackJson.ok) {
  throw new Error(`Slack chat.postMessage failed: ${slackJson.error || "unknown error"}`);
}

console.log(`Posted promotion-review notification for ${recordId} to #campaigns (ts=${slackJson.ts}).`);
output.set("posted", true);
