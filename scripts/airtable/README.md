# Airtable scripts

Airtable script source, version-controlled here and pasted into Airtable. It runs in
Airtable's sandbox and is **not** part of the Next app or ops-runner build.

## `activate-nomination.js` — the campaign "Activate" button

Fires the campaign activation flow for a single candidate row.

**Flow:** button click → a "When a button is clicked" **automation** → its **Run a script**
action (this file, runs on Airtable's servers) → `POST /campaigns/activate` on **ops-runner
directly** (`x-api-key` header) → the ops-runner `campaign-activate` job reads the row (Airtable
service), resolves the nomination vote, AI-seeds the pages, and runs the integration services
(Linear, Drive, Slack, PostHog), writing results back to the row.

How much of that runs is controlled by the optional **`mode`** input variable — see
[Activation modes](#activation-modes) below.

We use the **automation** path (not the Scripting extension) on purpose: the script runs
server-side, so the worker key never reaches a user's browser and there's no CORS.

### Build the automation in Airtable (step by step)

You start from the **automation**, not the button field — the trigger creates the button.

1. **Automations** (top bar) → **Create automation**. Name it e.g. `Activate campaign`.
2. **Add trigger** → **"When a button is clicked"** (a.k.a. *When record button clicked*).
3. In the trigger config, **create the button field** on the campaign table (e.g. `Activate`).
   This puts a clickable button on every row, wired to this automation. Pick a test record.
4. **Add action** → **Run a script**.
5. In the script action, add the **input variable**:
   - `recordId` → **+** → the *"When a button is clicked"* step → **Record (ID)**.
   - optionally `mode` → see [Activation modes](#activation-modes). Leave it off for the
     full pipeline.
6. In the same action, open the **Secrets** tab and add **two secrets** (redacted from logs,
   hidden from editors without secret access):
   - `workerApiKey` = the ops-runner `WORKER_API_KEY`.
   - `opsRunnerUrl` = the ops-runner droplet base URL (same value as the app's `OPS_RUNNER_URL`,
     see `deploy.md`; no trailing path).
7. **Paste** `activate-nomination.js` (no edits — it reads `input.config()` for `recordId` and
   `input.secret(...)` for the two secrets).
8. **Test** the step, confirm it returns 202, then **turn the automation on**.
9. Clicking `Activate` on any row now runs the automation → the script → ops-runner.

The script reads `input.config()` for the record and `input.secret(...)` for the worker key +
URL — the automation equivalent of the Scripting extension's `input.recordAsync`.

### Activation modes

The script sends an optional `mode` telling ops-runner how much of the pipeline to run.
Full matrix + rationale: [`ops-runner/README.md`](../../ops-runner/README.md#activation-modes).

| `mode` | What runs |
|---|---|
| *(input variable absent or empty)* | Everything — same as before modes existed |
| `vote` | Resolve the podcast + guest (creating the guest profile if missing) and cast the nomination vote |
| `vote-and-seed` | The above + AI-seed the three pages, tick the `Page Seeded` checkboxes, post the shared seeding notification |
| `full` | The above + Linear, Drive, the campaign Slack channel, PostHog, and the `Lifecycle` write-back |

Wire it either way:

- **A button per mode** — three automations, each with its own button field, `mode` set to a
  static value (or omitted for the full one). Clearest for the people clicking.
- **One button, driven by a field** — map `mode` to a single-select whose option names are
  exactly `vote` / `vote-and-seed` / `full`. Empty means full.

The script rejects any other value **before** calling ops-runner, listing the valid ones,
and ops-runner independently 400s on an unknown mode. Neither end silently falls back to
the full pipeline: Linear/Slack/PostHog create real, non-idempotent objects, so a typo must
not quietly spin up a duplicate project, channel and dashboard.

> ⚠️ **Deploy order.** Pasting the script is safe at any time — with no `mode` input
> variable it posts exactly the body it always did. But do **not** wire the `mode` variable
> until the ops-runner release that understands it is on the droplet: an older ops-runner
> ignores the unknown field, so a `vote` press would silently run the **full** pipeline.

A 409 from ops-runner means a *different* mode is already queued or running for that
record — the script surfaces it as its own message. Wait for that run to finish, then click
again.

### Security

- Calls ops-runner directly with the `WORKER_API_KEY` in the `x-api-key` header. Server-side
  automation = the key is never in a browser and there's no CORS.
- The worker key + URL are stored as **Secrets** (`input.secret`), so they're redacted from
  logs and hidden from editors without secret access. Note the worker key still authorizes
  **every** ops-runner job type — a dedicated activation-only key/route would scope it down if
  that becomes a concern. Rotate on personnel change.

> **Status:** live. The `campaign-activate` job runs the full pipeline — vote resolution,
> AI page seeding, Linear, Google Drive, the campaign Slack channel, PostHog, and the
> Airtable write-backs. The droplet needs `AIRTABLE_ACCESS_TOKEN` + `AIRTABLE_BASE_ID` (plus
> each integration's own key) set — see `ops-runner/.env.example` and `deploy.md`. Attio is
> deliberately **not** wired in (see `docs/tech-debt.md`).

## `promotion-review-notify.js` — Lite milestone complete, notify `#campaigns`

Fires when a Lite campaign's Linear milestone completes (detected by ops-runner's
`POST /webhooks/linear`, which flips this row's `Lifecycle` to `Promotion Pending` — see
`docs/features/campaign-ops/architecture.md` "Tiers: Lite → Simple"). Gathers the promotion-review
stats and posts them to `#campaigns` for an admin to approve or reject.

**Flow:** `Lifecycle` → `Promotion Pending` → a "When a record matches conditions"
**automation** → its **Run a script** action (this file) → `POST
/campaigns/promotion-review` on ops-runner (stats + formatted Slack text — all the
gathering/formatting logic lives there, this script only relays it) → the script posts
that text straight to Slack via `chat.postMessage`.

### Build the automation in Airtable (step by step)

1. **Automations** → **Create automation**. Name it e.g. `Lite milestone → notify campaigns`.
2. **Add trigger** → **"When a record matches conditions"**, table = NOMINATIONS,
   condition = `Lifecycle` is `Promotion Pending`.
3. **Add action** → **Run a script**.
4. Input variable: `recordId` → the trigger step's **Record ID**.
5. **Secrets** tab, add **four** secrets:
   - `workerApiKey` / `opsRunnerUrl` — same values as `activate-nomination.js`.
   - `slackBotToken` — the Campaign OPS Slack app's bot token (`xoxb-...`), needs the
     `chat:write` scope for `#campaigns`.
   - `campaignsChannelId` — the `#campaigns` channel's **id**, not its name (names can
     change; the id can't).
6. **Paste** `promotion-review-notify.js` (no edits).
7. **Test**, confirm a message lands in `#campaigns`, then turn the automation on.

### The Approve / Reject buttons — no ops-runner code, no Slack signing secret

The message's two buttons are **Slack Workflow Builder Link Triggers**, built once by hand
in Slack's UI — not Slack's app "Interactivity" feature, and not another Airtable
automation either. Each workflow:

1. **Trigger**: Link Trigger, with one input variable `recordId` (text).
2. **Step**: Airtable's own official Slack Workflow Builder step — **"Update record"** —
   targeting NOMINATIONS, record = `{{recordId}}`, setting:
   - "Approve" workflow → `Campaign Tier` = `Simple`.
   - "Reject" workflow → `Lifecycle` = `Rejected`.

Slack talks to Airtable's integration directly on the click — no server of ours is
involved, so there's no Slack signing secret, no `/webhooks/*` receiver, and no chance of
drift between "what the button says" and "what the workflow actually does" (it's the same
Airtable field editor an admin would use by hand).

Writing `Campaign Tier: "Simple"` is what fires the **existing** automation that calls
`POST /campaigns/promote` — promotion itself needs no new trigger, just this one field
write. Writing `Lifecycle: "Rejected"` needs no further automation at all.

`promotion-review-notify.js` needs the two workflows' Link Trigger URLs (with `?recordId=`
appended) to build its message — **not yet wired**: the script above posts the stats text
only, without the buttons, until those two workflows exist and their trigger URLs are
added as two more secrets.

> **Status:** not live yet. `POST /campaigns/promotion-review` is built and tested
> (`ops-runner/src/campaigns/promotionReviewStats.ts`), and this script is ready to paste
> in, but the automation hasn't been created in Airtable, the two Slack workflows don't
> exist yet, and Airtable's `Lifecycle` field is missing the `"Promotion Pending"` choice
> (the Airtable MCP's field-editing tool can only edit formulas, not singleSelect choices
> — add it by hand). Host/show-onboard status and PostHog traffic data are surfaced as
> "not tracked" in the message rather than guessed at — see the stats module's docstring.
