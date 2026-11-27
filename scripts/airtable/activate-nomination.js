/* eslint-disable */
/**
 * Airtable Automation "Run a script" action — "Activate nomination" campaign button.
 *
 * Runs SERVER-SIDE inside a "When a button is clicked" automation (not the browser), so the
 * worker API key never reaches an end user's browser and there's no CORS. See ./README.md
 * for the full Airtable setup.
 *
 * It calls ops-runner DIRECTLY: POST /campaigns/activate with the x-api-key header. The
 * ops-runner job reads the campaign row (Airtable service), resolves the vote, and — depending
 * on `mode` below — seeds the pages and runs the integration services (Linear, Drive, Slack,
 * PostHog), writing results back to the row.
 *
 * NOT part of any build — runs in Airtable's sandbox (globals: input, output, fetch). Tracked
 * here for version control; paste it into the automation's "Run a script" action.
 *
 * SECURITY NOTE: the worker key + URL are read via input.secret() (Airtable's Secrets tab),
 * so they're redacted from logs and hidden from editors without secret access. Note the
 * worker key still authorizes EVERY ops-runner job type, not just activation — a dedicated
 * activation-only key/route would scope that down if it ever matters. Rotate on personnel change.
 */

// recordId comes from the trigger (a plain input variable). The sensitive values come from
// the automation's Secrets tab via input.secret() — redacted from console output and hidden
// from editors without secret access. Nothing is hardcoded in the source.
//   Input variables: recordId → the "When a button is clicked" trigger's Record (ID)
//                    mode     → OPTIONAL, see below
//   Secrets:         workerApiKey = ops-runner WORKER_API_KEY
//                    opsRunnerUrl = ops-runner droplet base URL (no path)
const { recordId, mode } = input.config();
const workerApiKey = input.secret("workerApiKey");
const opsRunnerUrl = input.secret("opsRunnerUrl");

// How much of the pipeline to run. Leave the `mode` input variable off entirely (or empty) for
// the full activation — that posts the exact same body this script always posted.
//   vote          → resolve the podcast + guest (creating the guest profile if missing) and cast
//                   the nomination vote. Nothing else.
//   vote-and-seed → the above, plus AI-seed the nomination/podcast/guest pages, the Airtable
//                   "Page Seeded" checkboxes, and the #page-seeding Slack notification.
//   full          → the above, plus Linear, Google Drive, the campaign Slack channel, PostHog,
//                   and the Lifecycle write-back. This is the default.
// Wire it either as a static value (one automation/button per mode) or from a field on the row
// whose values are EXACTLY these strings.
const MODES = ["vote", "vote-and-seed", "full"];

if (!recordId) {
  throw new Error("No recordId — map the trigger's Record (ID) to an input variable named 'recordId'.");
}
if (!workerApiKey) {
  throw new Error("No workerApiKey — add a secret input variable 'workerApiKey' = ops-runner WORKER_API_KEY.");
}
if (!opsRunnerUrl) {
  throw new Error("No opsRunnerUrl — add a secret input variable 'opsRunnerUrl' = the ops-runner base URL.");
}

// An unmapped input variable is undefined; a mapped-but-empty field is "" or null. All three mean
// "not specified" → let ops-runner apply its default. Anything else must be one of MODES: fail
// HERE with the valid list rather than sending a typo and reading a 400 back out of the run log.
// Neither end falls through to the full pipeline on a bad value — Linear/PostHog/Slack each
// create real, non-idempotent objects.
const requestedMode = typeof mode === "string" ? mode.trim().toLowerCase() : "";
if (requestedMode && !MODES.includes(requestedMode)) {
  throw new Error(`Invalid mode "${mode}" — use one of ${MODES.join(", ")}, or leave it empty for the default (full).`);
}

const base = String(opsRunnerUrl).replace(/\/$/, "");
const res = await fetch(`${base}/campaigns/activate`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": workerApiKey,
  },
  body: JSON.stringify(requestedMode ? { recordId, mode: requestedMode } : { recordId }),
});

let json = {};
try {
  json = await res.json();
} catch {}

// 409 = a DIFFERENT mode is already queued or running for this record. Called out separately
// because it isn't really a failure of this request — ops-runner deliberately refuses to run two
// pipelines against one record, so the answer is "wait for that one to finish, then re-click".
if (res.status === 409) {
  throw new Error(`Activation refused: ${json.message || json.error || "another activation is already running for this record"}`);
}
if (!res.ok || json.success === false) {
  throw new Error(`Activation failed (HTTP ${res.status}): ${json.error || "no detail"}`);
}

console.log(
  `Activation queued for ${recordId} in ${requestedMode || "full"} mode (deduped=${json.data ? json.data.deduped : "?"}).`
);
output.set("activated", true);
