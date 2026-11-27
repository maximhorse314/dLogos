# Campaign Ops — Activation Pipeline

Status: **Active** — activation, promotion, the Linear webhook, and the promotion-review
stats endpoint are all built. What's left is entirely Slack/Airtable configuration, not
ops-runner code (two Airtable automations + two Slack Workflow Builder workflows) — see
[Tiers: Lite → Simple](#tiers-lite--simple).

One Airtable button turns a researched campaign row into a real, running dLogos campaign:
a nomination vote, three AI-seeded pages, a Linear project (Lite-tier issues, both
milestones), and a Drive folder tree, with status written back to the row. Every campaign
starts **Lite**; **Simple** is reached only by promoting an existing Lite campaign (a
second job, `runCampaignPromote`, triggered by `POST /campaigns/promote`), which is when
the dedicated Slack channel and PostHog dashboard get created. A Linear webhook detects
the Lite milestone completing and flags the row for promotion review — see below.

Related: [seeding.md](../seeding/architecture.md) (the *admin-reviewed* seeding path this shares prompts
and write policy with) · [tech-debt.md](../../tech-debt.md).

## Design pillars

1. **The vote is a hard gate; everything else is best-effort.** If dLogos can't resolve
   the podcast or the guest, there is no campaign, and nothing else runs. Past that point
   the product intent is "as many things succeed as possible, only failed things go
   missing" — so the legs run in parallel under `Promise.allSettled` and each final step is
   gated only on the legs it actually needs, never on all of them.
2. **One trigger, three amounts of work.** `mode` scales the pipeline down without a second
   endpoint, a second job type, or a second script (see [Activation modes](#activation-modes)).
3. **Every campaign starts Lite; Simple is a promotion, not a starting point.** One Linear
   project, created once, carries both milestones from day one — promotion adds the Simple
   milestone's issues and the heavier integrations to that SAME project rather than creating
   a second one. See [Tiers: Lite → Simple](#tiers-lite--simple).
4. **No silent success.** A skipped leg is not a failed leg; a failed *section* is reported
   rather than swallowed; an unknown mode is rejected rather than defaulted.
5. **External ids and rosters live in named constants with their evidence.**
   `campaigns/posthog/ids.ts`, `campaigns/slack/ids.ts` — never inline at a call site.

## Key considerations

- **The integration legs are not idempotent.** A second run mints a second Linear project
  and Drive folder tree. That single fact drives the dedupe design, the 400-on-unknown-mode,
  and the 409-on-mode-conflict below.
- **A `succeeded` job does not mean a seeded page.** Each section is best-effort inside the
  seeding leg, so the leg resolves even when every section failed. The per-section reason
  lives only in the Slack thread replies — which is why the shared channel gained one
  (two real campaigns sat at `Nomination (0/5)` for days with the reason invisible).
- **Slack chat mrkdwn ≠ Slack canvas markdown.** `<url|label>` is clickable in a message and
  inert text in a canvas; `[label](url)` is the reverse. `formatSeedingStatusLines` serves
  both, used by promotion's dedicated-channel canvas the same way it always served the
  pre-tiers full-mode canvas.
- **Airtable's lookup fields can't be written.** `Podcast Page Seeded` / `Speaker Page Seeded`
  on NOMINATIONS are lookups off PODCASTS/CONTACTS; writing the underlying row's own
  checkbox is what populates them. Writing the lookup 422s.

## Tiers: Lite → Simple

Every campaign starts **Lite** (`campaigns/linear/tiers.ts`'s `TIERS.lite`). There is no
"start as Simple" path. `buildLinearCampaignFromTemplate` (`campaigns/linear/index.ts`)
creates ONE Linear project with **both** milestones ("Tier 1 - Lite Campaign", "Tier 2 -
Simple Campaign") but only the Lite milestone's issues — the Simple milestone stays empty
until promotion. Lite also gets the campaign's own dLogos pages (nomination/podcast/guest)
attached as Linear project Resources, plus the Google Drive folder (attached once both
legs resolve, in `campaignActivate.ts`). No dedicated Slack channel or PostHog dashboard
exist at Lite time — the shared `#page-seeding` channel is the only Slack surface a Lite
activation touches.

The project's **overview content** is AI-generated (`campaigns/linear/generateOverview.ts`
+ the `campaign.liteOverview` prompt key) the same way a seeding section is: hydrated from
the researched Airtable row (`campaignContext.ts`'s widest field selection — rationale AND
risk fields, since this argues the whole campaign's premise, not one narrow section), then
assembled by `campaigns/linear/template.ts`'s `buildLiteOverviewContent`. Two sections are
always present ("why this campaign" / "the Lite goal"); three are situational (editorial
guardrails / debate spine / proof threshold) and render only when the model actually
returns them — matching the real reference projects, where the Amodei/Hard Fork campaign
had none of the three and the Wilson/Owens campaign had all three. Generation is
best-effort: `admin_management_disabled` skips it outright, and any hydration/LLM failure
falls back to a deterministic-only overview (`_Generation unavailable — fill in
manually._`) rather than blocking Linear project creation. The "Lite timing" section
(`L0`/`L+1`/…) is NOT AI-generated — it's computed from `TIERS.lite`'s own
`dueOffsetDays`, so it can never drift from the issues' actual due dates.

`TIERS` is a plain `Record<CampaignTierKey, TierDefinition>` — adding a Tier 3 later is one
new entry plus a `TIER_ORDER` slot, no branching logic elsewhere needs to change. Every
issue's `dueOffsetDays` is relative to that tier's own start date (`L0` for Lite, `S0` for
Simple) — computed fresh (`new Date()`) at build time, not read from Airtable.

### Promotion (built): `POST /campaigns/promote` → `runCampaignPromote`

`ops-runner/src/queue/jobs/campaignPromote.ts` — a fixed amount of work, no `mode`. Reads
the row's stored `Linear Project URL` (fails fast if absent — a campaign that was never
activated can't be promoted), then:

1. Re-runs `hydrateCampaignVars` + `resolveCampaignVote`. Both are idempotent find-or-create
   operations, so this is safe to repeat — it's the only way to get `CampaignVars`' real
   `podcastPageUrl`/`guestPageUrl` back, since neither is ever persisted to Airtable.
2. `promoteLinearCampaignToSimple` (`campaigns/linear/index.ts`) looks up the SAME project
   via `getProjectBySlugOrId` — Linear's `project(id)` query accepts either the real UUID
   or the URL's trailing slug (confirmed against `@linear/sdk` 88.0.0's own doc comment;
   not spelled out in Linear's public docs), so no separate "Linear Project ID" field was
   ever needed. Finds the already-existing (empty) "Tier 2 - Simple Campaign" milestone and
   creates that tier's issues + relations under it — never a second project.
3. Re-runs `runCampaignSeeding` (gap-fill, same as Lite) and reports it via
   `postCampaignSeedingReport` — the exact same shared builder `#page-seeding` uses (see
   the [seeding-notification refactor](#the-shared-seeding-channel) above), just pointed at
   the campaign's own new channel instead.
4. Creates the dedicated Slack channel (`buildSlackCampaignChannel` — same builder the old
   pre-tiers pipeline used) and the PostHog dashboard, writes `Slack Channel URL` /
   `Posthog Dashboard URL` to Airtable, and attaches both as Linear project Resources
   (Drive + the three dLogos pages were already attached at Lite time).
5. Re-renders the project overview: fetches the CURRENT content (from the same
   `getProjectBySlugOrId` lookup) and prepends the "connect Slack channel" ACTION REQUIRED
   notice via `prependSlackConnectBanner` — the AI-authored sections are never regenerated,
   so promotion can't introduce drift from what Lite time actually said.
6. Updates the canvas with final links, posts page-urls, subscribes the PostHog dashboard
   to the new Slack channel, then writes `Campaign Tier: "Simple"` and `Lifecycle`
   (`Live`/`Live with Issues`, same allow-list rule as activation — every attempted seeding
   section must actually have data).

### The trigger chain that calls `/campaigns/promote`

**Step 1 (built): `POST /webhooks/linear`.** `ops-runner/src/http/routes/linearWebhook.ts`
— the only ops-runner route Linear itself calls, so it's mounted **unauthenticated** (no
`x-api-key` — Linear never sends one) and verifies its own caller via HMAC signature
instead (`services/linear/webhookVerify.ts`, wrapping `@linear/sdk`'s
`LinearWebhookClient` — new dependency, gated behind `LINEAR_WEBHOOK_SECRET`; unset means
503, same fail-closed convention as every other integration). On an `Issue` `update` event
where the issue just completed:
1. Fetches the issue's milestone (`getProjectMilestoneById`, `services/linear`) and checks
   **Linear's own computed `status === "done"`** — no need to fetch and check every issue
   in the milestone individually.
2. Confirms it's the Lite milestone by name, and defensively confirms the parent project's
   name starts with `LITE CAMPAIGN:` (only our own campaign projects are named that way).
3. Looks up the NOMINATIONS row by `findRecords` (`services/airtable` — new capability,
   `filterByFormula` search) matching `{Linear Project URL}` against the project's URL,
   since the webhook payload carries no Airtable record id at all.
4. Guards against re-flipping an already-decided campaign — only writes
   `Lifecycle: "Promotion Pending"` (**a new choice, not yet added to the Airtable
   field** — the Airtable MCP's `update_field` tool can only edit formulas, not
   singleSelect choices, so this needs to be added by hand in Airtable's UI) when
   `Campaign Tier` is still `"Lite"` and `Lifecycle` isn't already `"Promotion Pending"`.

Responds `200` immediately after signature verification (Linear retries on non-2xx), then
does the lookup/write best-effort — a downstream Airtable hiccup must not cause Linear to
redeliver an event it already successfully sent.

**Step 2 (built): `POST /campaigns/promotion-review`.** `ops-runner/src/campaigns/
promotionReviewStats.ts` + the route in `http/routes/campaigns.ts`. Deliberately
**synchronous, not a background job** — the Airtable script calling it needs the actual
stats text back in the same request to relay to Slack, and the work (a couple of
Supabase/Airtable reads) is fast enough that queuing would only add complexity. Re-runs
`hydrateCampaignVars` + `resolveCampaignVote` (idempotent, same as promotion) to get the
real podcast/guest ids, then:
- **Verified votes**: a plain count of `nomination_signatures` for that podcast+guest —
  the same count the nomination page itself shows as "Verified Votes" (there's no separate
  `verified` flag; every row there is one, since verification happens at signup).
- **Catalysts agreed**: `OUTREACH_LOG` rows linked to this nomination with `Success`
  checked, via `findRecords`'s `filterByFormula` (the `FIND(id, ARRAYJOIN(...))` idiom —
  Airtable has no direct equality operator for a linked-record field).
- **Host/show onboard** and **PostHog traffic**: stated as **not tracked** rather than
  guessed at — nothing computes the former today, and the latter needs a dashboard that
  doesn't exist until promotion. Consistent with this doc's "no silent success" rule.

All formatting lives in `formatPromotionReviewMessage` (ops-runner, tested), so the
Airtable script is a pure relay with no business logic of its own — see
`scripts/airtable/promotion-review-notify.js`.

**Steps 3–4 (not built): posting + the decision itself.** Needs **zero further
ops-runner code** — no Slack signing secret, no Slack Interactivity, no second ops-runner
webhook receiver:

1. `promotion-review-notify.js` (an Airtable automation firing on `Lifecycle` →
   `"Promotion Pending"`, same thin-script pattern as `activate-nomination.js`) calls the
   endpoint above, then posts the returned text **directly to Slack** via
   `chat.postMessage` (bot token from Airtable's own Secrets tab).
2. The message's Approve/Reject buttons are **Slack Workflow Builder Link Triggers** (two
   workflows, built once by hand in Slack's UI — same one-time-setup spirit as an Airtable
   Automation), each taking `recordId` as an input variable and using **Airtable's own
   official Slack Workflow Builder step** ("Update record") to write
   `Campaign Tier: "Simple"` or `Lifecycle: "Rejected"` directly. No server of ours is
   involved in the click — Slack talks to Airtable's integration directly.
3. A second Airtable automation fires on `Campaign Tier` becoming `"Simple"` and calls
   `POST /campaigns/promote` (already built, above).

No Airtable webhook and no Slack Interactivity are used anywhere in this design — Airtable
Automations remain the one trigger surface for pipeline actions, matching how activation
itself already works, and Slack Workflow Builder + Airtable's native integration handles
the decision write with no code of ours in the loop.

## Core components

| File | Role |
|---|---|
| `scripts/airtable/activate-nomination.js` | The Airtable Automation "Run a script" action. Validates `mode`, POSTs `{recordId, mode?}`. Not part of any build. |
| `ops-runner/src/http/routes/campaigns.ts` | `POST /campaigns/activate`. Validates `mode`, 409s on a mode conflict, submits the durable job. |
| `ops-runner/src/mcp/server.ts` | `activate_campaign` MCP tool — the second doorway onto the same job. No logic of its own. |
| `ops-runner/src/queue/jobs/campaignActivate.ts` | `runCampaignActivate(recordId, mode)` — the orchestrator, plus `startCampaignIntegrationLegs` (Linear + Drive, the two full-mode-only legs). |
| `ops-runner/src/campaigns/hydrateCampaignVars.ts` | Airtable row → `CampaignVars`, the one shape every integration template reads. |
| `ops-runner/src/campaigns/vote/index.ts` | `resolveCampaignVote` — over the app's services (2026-10-16): the show by `search.searchPodcasts`, the guest by `catalysts.findOrCreateCatalystProfile` (X handle) or `webPeopleSearch.mintPersonByName` (name), the platform's vote by `votes.castPublicVote`, and the real page URLs. |
| `ops-runner/src/campaigns/seeding/` | `runCampaignSeeding` (its missing-section checks are `services/seeding` `missing.ts`) + `sections.ts` (native counterpart to the app's seed registry) + the Airtable write-backs (`writeSeedingStatusToAirtable.ts`, incl. the vote-fact writers `writeGuestPageUrlToAirtable`/`writeNominationVoteFactsToAirtable`, which stamps `Campaign Tier: "Lite"`). |
| `ops-runner/src/campaigns/linear/tiers.ts` | The tier registry — milestone name/description, issue templates, due-date offsets, and relations, one entry per `CampaignTierKey`. |
| `ops-runner/src/campaigns/linear/generateOverview.ts` | `generateLiteOverviewContent` — the only DB/LLM call in the Linear leg; hydrates + generates the `campaign.liteOverview` prompt, best-effort (`null` on any failure or when disabled). |
| `ops-runner/src/campaigns/linear/template.ts` | `buildLiteOverviewContent` — pure markdown assembly (AI sections + computed Lite timing + deterministic sections), no I/O of its own. |
| `ops-runner/src/campaigns/{linear,slack,googleDrive,posthog}/` | One entry point per integration, all reading `CampaignVars`. Linear + Drive write `Linear Project URL` / `Google Drive URL` inside `campaignActivate.ts`; Slack + PostHog write `Slack Channel URL` / `Posthog Dashboard URL` inside `campaignPromote.ts` (promotion-only — Lite never creates either). |
| `ops-runner/src/queue/jobs/campaignPromote.ts` | `runCampaignPromote(recordId)` — the promotion orchestrator: Simple-tier issues, re-seed, dedicated Slack channel + PostHog dashboard, resource attachments, overview re-render, `Campaign Tier`/`Lifecycle` write-back. |
| `ops-runner/src/http/routes/campaigns.ts` (`/campaigns/promote`) | Thin submit-the-job route, same dedupe-on-recordId shape as `/campaigns/activate`, no `mode`. |
| `ops-runner/src/campaigns/linear/index.ts` (`promoteLinearCampaignToSimple`) | Looks up the existing project via `getProjectBySlugOrId` (`services/linear`), finds its empty Simple milestone, creates that tier's issues under it. Never creates a second project. |
| `ops-runner/src/campaigns/slack/seedingReport.ts` | Every seeding message: campaign-channel page URLs + status + thread, and the shared-channel notification + thread. |
| `ops-runner/src/campaigns/slack/ids.ts` | The shared-channel mention roster (live-verified). |
| `ops-runner/src/http/routes/linearWebhook.ts` (`/webhooks/linear`) | Unauthenticated (Linear-signed) receiver — detects the Lite milestone completing, flags the Airtable row `Lifecycle: "Promotion Pending"`. |
| `ops-runner/src/services/linear/webhookVerify.ts` | Wraps `@linear/sdk/webhooks`'s `LinearWebhookClient` — HMAC signature verification + payload parsing, gated behind `LINEAR_WEBHOOK_SECRET`. |
| `ops-runner/src/services/linear/index.ts` (`getProjectMilestoneById`) | Fetches a milestone by id, including Linear's own computed `status` ("done" when every issue in it is complete) and its parent project. |
| `ops-runner/src/services/airtable/index.ts` (`findRecords`) | `filterByFormula` lookup — how the webhook finds a NOMINATIONS row from a Linear project URL alone, with no Airtable record id anywhere in the webhook payload. Also how the stats endpoint counts `OUTREACH_LOG` catalyst rows. |
| `ops-runner/src/campaigns/promotionReviewStats.ts` | `gatherPromotionReviewStats` + `formatPromotionReviewMessage` — verified votes, catalysts agreed, and the full ready-to-post Slack text; host/show-onboard + PostHog stated as untracked rather than guessed. |
| `ops-runner/src/http/routes/campaigns.ts` (`/campaigns/promotion-review`) | Synchronous (not a job) — the caller needs the stats text back in the same request. |
| `scripts/airtable/promotion-review-notify.js` | The Airtable automation script — calls the endpoint above, then posts the result straight to Slack. Zero business logic of its own. |

## Activation modes

```mermaid
flowchart TD
    T["Airtable button<br/>POST /campaigns/activate {recordId, mode?}"] --> V{"mode valid?"}
    V -- "unknown" --> R400["400 — never defaults to full"]
    V -- "ok" --> D{"different mode<br/>already active?"}
    D -- "yes" --> R409["409 — wait, then re-trigger"]
    D -- "no" --> J["campaign-activate job<br/>dedupe key = recordId"]

    J --> H["getRecord → hydrateCampaignVars"]
    H --> G["resolveCampaignVote<br/><i>HARD GATE</i><br/>podcast + guest profile + vote"]
    G --> U["CONTACTS 'dLogos URL'<br/>NOMINATIONS 'dLogos URL' + 'Campaign Tier: Lite'<br/><i>all modes</i>"]
    U --> M{"mode"}

    M -- "vote" --> STOP(["done"])

    M -- "vote-and-seed / full" --> S["runCampaignSeeding<br/>nomination · podcast · guest"]
    M -- "full only" --> I["Linear (both milestones,<br/>Lite issues only) · Drive<br/><i>parallel, allSettled, each writes its own URL field back</i>"]

    S --> W["Airtable 'Page Seeded' checkboxes"]
    I --> F["Drive folder attached as<br/>Linear project resource"]
    W --> N["shared #page-seeding channel:<br/>status + mention, breakdown in thread"]
    F --> L
    N --> L{"mode == full?"}
    L -- "yes" --> LC["Airtable Lifecycle:<br/>Live / Live with Issues"]
    L -- "no" --> STOP2(["done"])
    LC --> STOP2
    LC -.->|"Lite milestone completes<br/>(future: Linear webhook)"| PP["Lifecycle: Promotion Pending"]
    PP -.->|"admin approves in #campaigns<br/>(future: promotion job)"| SIMPLE["Campaign Tier: Simple<br/>Simple milestone issues + Slack channel + PostHog"]
```

`mode` is `"vote" | "vote-and-seed" | "full"`; **absent means `full`**, which is
byte-identical to the behaviour before modes existed. The matrix lives in
[`ops-runner/README.md`](../../../ops-runner/README.md#activation-modes) — one copy, not two.

Three decisions worth the words:

- **An unknown mode is a 400, not a fall-through to `full`.** A typo'd flag on an Airtable
  button would otherwise spend real LLM money and leave a duplicate project and folder
  behind. The script validates too, so a bad value never leaves Airtable.
- **The dedupe key is `recordId`, not `recordId:mode`.** Two pipelines must never run
  against one record concurrently — they would race the same seeding writes. But that alone
  would swallow a *different* mode submitted mid-run and report it as a successful dedupe,
  so the route 409s on that case instead. Only `queued`/`running` jobs match, so a
  *completed* vote run never blocks a later full run.
- **`Lifecycle` is `full`-only.** It is computed from "did every leg settle", and in
  vote-and-seed neither Linear nor Drive ran — it would write `Live` for a campaign with no
  project or folder. Writing nothing beats writing a wrong `Live`. A full-mode Lite
  activation DOES reach Live/Live with Issues — Lifecycle is not reserved for Simple.

## The shared seeding channel

`SLACK_SEEDING_CHANNEL_ID` (currently `#page-seeding`, id-only in config — the name is never
in code) gets one notification per seeded activation, in **both** seeding modes:

```
*Gavin Newsom x The Joe Rogan Experience* — <…|campaign channel> · cc <@U0BGW5Y79GX>
🔴 <…/podcasts/the-joe-rogan-experience-684639a4|Podcast> (6/7)
🔴 <…/guests/gavin-newsom-744d93|Nomination> (0/5)
🔴 <…/gavin-newsom-744d93|Guest> (2/3)
  └ thread ── *Nomination*  ❌ catalysts: <reason>  ⚠️ embedded_media: generated nothing …
```

- The **thread reply** is the same text `formatSeedingDetail` gives the campaign channel, so
  the two can't drift — and for a vote-and-seed run it's the only place that detail exists.
- **One shared builder, any destination.** `postCampaignSeedingReport` and
  `postSeedingChannelNotification` both call the same internal `postSeedingStatusAndDetail`
  (`campaigns/slack/seedingReport.ts`) — the only difference between destinations is the
  header line each passes in. `postCampaignSeedingReport(deps, channelId, vars, report)`
  already takes an arbitrary `channelId`, so re-seeding a section into a promoted
  campaign's own Simple-tier channel (once promotion exists) is the same call with a
  different id, not a new function.
- **Page names are links** via the optional url map (keyed by report page id, so the guest
  page is `speaker`, not its `Guest` label).
- The **mention** must be `<@Uxxxx>`; a literal `@name` in text notifies nobody.
- Unset channel id ⇒ clean no-op. The whole call is best-effort: it now runs outside the
  Slack-leg gate, and `getSlackClient()` throws synchronously when unconfigured, so a
  notification problem must never fail an activation whose vote and seeding both happened.

## Trade-offs

- **In-memory queue, durable record.** The scheduler is `InMemoryQueue`; the truth is the
  `background_jobs` row. A restart loses queued work — accepted, with `defineBackgroundJob`
  as the single swap point for a real message queue.
- **A native copy of the seeding registry.** `ops-runner/src/campaigns/seeding/sections.ts`
  has its own `formatRows` (generation output → rows; the app's unused copy was removed),
  because campaign-ops writes the model's output straight to the DB with no review queue to
  reconcile, while the app writes through `buildWriteOps`. Two places to update when a
  section changes; tracked in [tech-debt.md](../../tech-debt.md).
- **Fan-out breadth over transactionality.** No rollback across Linear/Drive/seeding at
  activation, or across Linear/seeding/Slack/PostHog at promotion. A half-built campaign
  (or half-promoted one) is deliberately preferred to an all-or-nothing failure, at the
  cost of manual cleanup — unlike activation's legs, promotion's steps run sequentially,
  not under `Promise.allSettled`, so a failure partway through does leave later steps
  un-attempted rather than independently settled.
- **`mode` gates behaviour, not permissions.** Anyone with the worker API key can run any
  mode; the key already authorizes every job type.

## Strengths & weaknesses

**Strengths.** One canonical `CampaignVars` for every integration template. Per-leg failure
isolation that has survived real production failures. Honest reporting all the way through
(`no_content` ≠ `seeded`; skipped ≠ failed). Two doorways (HTTP, MCP) with zero duplicated
logic. External ids carry their verification evidence in code.

**Weaknesses.** No per-leg retry or resume — a failed leg means re-running the whole
activation, which duplicates the legs that succeeded. Promotion is worse on this front: it's
a straight-line sequence, not `allSettled` legs, so a failure partway through (say, Slack
succeeds but PostHog throws) leaves later steps (resources, overview re-render, canvas,
`Campaign Tier`/`Lifecycle`) never attempted — re-running is the only recovery path today,
and `buildSlackCampaignChannel`/`buildPostHogCampaignFromTemplate` are exactly as
non-idempotent on a second promotion attempt as they are on a second activation. No Airtable
status field for a *failed* activation or promotion (logs only). Seeding quality depends on
prompt rows that live in the DB, where a migration can clobber them invisibly (see below).
Cross-leg ordering is implicit in the function body rather than declared.

## Feedback & improvements

Lessons from real runs:

- **A migration silently broke a section for every campaign.** Three 2026-07-29 catalyst
  migrations each did `SET user_prompt = E'<whole template>'` from a stale copy,
  reintroducing a `{{x_handle}}` token the registry no longer hydrates —
  `interpolate` throws on any template token that isn't hydrated, so `nomination.catalysts`
  failed 100% of the time. Nothing in CI compares migration template tokens against
  `declaredVars`. **Rule: edit prompt templates with `replace()` on a needle, or add a
  `DO $$` block asserting the final token set** — the 2026-07-27 migrations did exactly that
  and were safe. Fix + CI guard tracked in [tech-debt.md](../../tech-debt.md).
- **A provider running out of credits looks like a broken feature.** One exhausted Anthropic
  key took out 8 sections across all three pages, which read as "the nomination leg is
  broken". The fail-fast, never-retry credit path is right; the missing piece was
  visibility, now addressed by the shared channel's thread reply.
- **`no_content` had to become its own status.** Reporting an empty generation as `seeded`
  produced "🟢 Nomination (5/5)" on a blank page and wrote `Lifecycle: Live`.
- **PostHog's Slack app must be invited to the channel** or its dashboard subscription
  silently never delivers (`POSTHOG_SLACK_BOT_USER_ID`) — applies to promotion's channel
  the same way it applied to the old pre-tiers full-mode one.

Wanted next: the promotion-review stats endpoint + the two Slack Workflow Builder
automations that finish the trigger chain (see
[Tiers: Lite → Simple](#tiers-lite--simple)) — the Linear webhook side is done; adding the
`"Promotion Pending"` choice to Airtable's `Lifecycle` field by hand (the Airtable MCP
can't edit singleSelect choices); per-step retry/resume for promotion in particular, since
a failure partway through is a duplicating re-run risk the same way a failed activation
is; an Airtable status field for a failed activation or promotion; a `vote`-mode status
signal (today a vote-only run leaves no trace on the row beyond the URL).

## Future: campaign role registry (not yet built)

Role and person are conflated today: the Simple tier's issues all hardcode `assigneeId:
GROWTH_USER_IDS.pruthvi` (`linear/tiers.ts`'s `SIMPLE_ISSUES`), the project `leadId` is the
same constant (`DEFAULT_LEAD_ID`), and the shared Slack channel always pings the same
hardcoded `SEEDING_MENTION_USER_IDS` (`slack/ids.ts`) regardless of what the issue or alert
is about. (The Lite tier's issues already carry per-issue assignees — Brian/Pruthvi/TJ/
Sufyan/Arnob — reverse-engineered from the real reference projects; Simple's flat-Pruthvi
default is the one still worth revisiting here.)

Proposed: a canonical `campaigns/roles.ts` registry — roles `owner | tech_support | content
| outreach`, each mapping to one or more assignees (Linear user id + Slack user id). One
registry, same taxonomy-→-one-registry pattern as `ai_prompt_registry.ts` /
`seedSectionRegistry.ts`. Consumers once built:
- `linear/tiers.ts` — assign each `SIMPLE_ISSUES` entry's `assigneeId` by role instead of
  the flat Pruthvi default. `GROWTH_LABEL_IDS` (`copy`, `distributionAndOutreach`, …) already
  imply which role each template issue belongs to, so the role-to-label mapping is mostly
  already implicit in `tiers.ts` — it just isn't wired to a per-role assignee yet.
- `slack/ids.ts` / `seedingReport.ts` — mention the right role's people in the campaign
  channel and the shared seeding-channel notification/thread, instead of one fixed user.
- Any future role-scoped alert (e.g. tech-support-only ping on a failed leg).

Deferred: no consumer needs it yet — today there's one person per Linear/Growth-team role
(`GROWTH_USER_IDS`) and one Slack mention target. Building this needs a design decision
first on multi-assignee-per-role fan-out (round-robin vs. all-of-them vs. one canonical
"primary").
