# ops-runner ↔ Linear — Design

**Status:** Planned
**Date:** 2026-07-02
**Owner:** Arnob
**Architecture doc (to be created with the code):** `docs/features/campaign-ops/architecture.md`
**Part of:** Campaign Ops (integrations delivered as separate per-integration specs — Linear first)

## Summary

Connect the `ops-runner` backend service to **Linear** so it can **create campaign
projects from the "Simple Campaign Template"** and **inject data** (issues, sub-issues,
comments, state changes) into them. This phase delivers a reusable **Linear client
singleton** plus an **injected-deps Linear service** implementing the phase-1
operations, and a **smoke-test script** proving the real connection works.

No HTTP routes or background jobs yet — there is no caller; the task is "set up the
connection." The service surface is designed so wiring `defineBackgroundJob` + a route
later is purely additive (same as the Drive phase).

## Goals

- One reusable Linear client singleton in ops-runner (memoized, mirrors
  `services/supabase.ts`).
- A Linear service exposing phase-1 operations: create a project **from a template**,
  find/create/complete issues, create sub-issues, add comments.
- A local smoke-test script that exercises the real Linear API end-to-end (creates a
  throwaway project from the template and prints its URL).
- Secrets loaded from the droplet env (never committed), consistent with existing
  ops-runner integrations (supabase, resend, llm, google).
- Unit tests that run in CI without network access.

## Non-goals (deferred)

- **HTTP routes and background jobs.** Added when a concrete consumer exists (the
  campaign-ops "Accepted" flow). The service surface is built so a route + queued job
  are additive.
- **The end-to-end campaign flow** (Drive folders, Slack channel, Attio list, PostHog
  dashboard, seeding). Each is its own integration spec; this spec is Linear only.
- **Webhook ingestion from Linear** (e.g. reacting to a status change). Out of scope.
- **Bulk issue/label/cycle management** beyond the phase-1 helpers below. One method
  each, added when a caller needs them.

## Decisions (locked)

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Auth credential | **Personal API key** of a service/bot user (`LINEAR_API_KEY`) | Headless, no OAuth consent flow. ops-runner loads all secrets from the droplet env. |
| SDK | **`@linear/sdk`** (`new LinearClient({ apiKey })`) | Official SDK; typed GraphQL client, handles requests/pagination. One dep. |
| Project from template | **`projectCreate({ name, teamIds, templateId })`** | Linear's `ProjectCreateInput` supports `templateId`; instantiating a project template creates the project **with its predefined milestones + issues**. (Verified against the Linear schema + docs.) |
| Structure ownership | **Template lives in Linear**, referenced by id (`LINEAR_CAMPAIGN_TEMPLATE_ID`) | User decision: the "Simple Campaign Template" is authored in Linear's UI; ops-runner references it. No code-defined milestone/task structure. |
| Service structure | **Flat `services/linear/`** (no separate auth core) | Unlike Google (one auth shared across Drive/Sheets/Docs), Linear's auth *is* its client — a split core would be ceremony. |
| Exposure | **Service surface + smoke-test script** | No caller yet; routes/jobs are additive later. |
| Env isolation | Staging vs prod point `LINEAR_TEAM_ID` at **separate teams** | Linear is one workspace with no staging clone; a separate (sandbox) team keeps staging writes out of prod campaigns. Mirrors Drive's separate `GOOGLE_SHARED_DRIVE_ID` per environment — honors the "environment-gated external writes" pillar without a boolean flag. |

## Architecture

Follows existing ops-runner conventions: a **memoized singleton** for the shared
client (mirrors `services/supabase.ts`) + **injected-deps** style for the testable
service functions (mirrors `services/resend/`).

```
ops-runner/src/
  config.ts                       # + linear fields (see Config)
  services/
    linear/
      client.ts                   # getLinearClient() singleton, isLinearConfigured()
      index.ts                    # phase-1 operations (injected client)
      types.ts                    # LinearDeps { client }, CampaignProject, IssueRef
  scripts/
    linear-smoke.ts               # real-API E2E proof
  __tests__/
    linear.test.ts
```

### Component: `services/linear/client.ts`

- `getLinearClient()` — memoized module-level singleton (like `supabase.ts`'s
  `let client`); builds `new LinearClient({ apiKey: config.linearApiKey })` once,
  reuses it. Throws a clear, non-leaking `"Linear not configured: set LINEAR_API_KEY"`
  when unset (mirrors resend/supabase).
- `isLinearConfigured()` — `true` iff `LINEAR_API_KEY` **and** `LINEAR_TEAM_ID` are
  present. Lets callers check before calling.

### Component: `services/linear/types.ts`

```ts
export interface LinearDeps { client: LinearClient; }
export interface CampaignProject { id: string; url: string; name: string; }
export interface IssueRef { id: string; identifier: string; url: string; }
```

### Component: `services/linear/index.ts`

All functions take `deps: LinearDeps` (injected → mockable). Team/template default
from config when the caller omits them.

- `createCampaignProject(deps, { name, teamId?, templateId?, description? })` →
  `client.createProject({ name, teamIds: [teamId], templateId, description })`.
  `teamId` defaults to `config.linearTeamId`, `templateId` to
  `config.linearCampaignTemplateId`. Returns `CampaignProject` (`{ id, url, name }`).
  **Headline capability** — instantiates the template with its milestones + issues.
- `findProjectIssue(deps, projectId, name)` → find an issue by (case-insensitive)
  name/title within a project; returns `IssueRef | null`. Used to locate the
  template's `"Seeding"` / `"Post Launch"` issues after instantiation.
- `completeIssue(deps, issueId)` → resolve the issue's team's **completed-type**
  workflow state (`type === 'completed'`) and `client.updateIssue(issueId, { stateId })`.
  Linear "done" is a workflow state, not a boolean — so we resolve the state, not set
  a flag.
- `createIssue(deps, { teamId?, projectId?, parentId?, title, description?, assigneeId? })`
  → `client.createIssue(...)`; returns `IssueRef`. Foundation for sub-tasks (e.g.
  "Review FAN_NAME's video" under the Post Launch issue via `parentId`) and injected
  work.
- `addComment(deps, issueId, body)` → `client.createComment({ issueId, body })`; for
  injecting info / submitting drafts onto tickets. Returns `void` (or the comment id).

Helpers stay thin so tests mock only the `client` methods they call.

### Component: `scripts/linear-smoke.ts`

Reads config, builds `getLinearClient()`, then runs a real sequence and logs each
result: `createCampaignProject({ name: 'ops-runner-smoke <ts>' })` → print project URL
→ `findProjectIssue(project.id, 'Seeding')` → `addComment(seeding.id, '...')` →
`completeIssue(seeding.id)`. Prints the project URL so the operator can eyeball the
instantiated template. Run: `cd ops-runner && npx tsx src/scripts/linear-smoke.ts`.
(Creates real data in whatever team `LINEAR_TEAM_ID` points at — use the sandbox team.)

## Config & environment

`ops-runner/src/config.ts` (via the existing `optional()` helper) + `.env.example`:

| Env var | Meaning |
|---------|---------|
| `LINEAR_API_KEY` | Personal API key of a service/bot user in the workspace. |
| `LINEAR_TEAM_ID` | Default team new campaign projects are created under (Growth in prod; a **sandbox team** in staging). |
| `LINEAR_CAMPAIGN_TEMPLATE_ID` | The "Simple Campaign Template" project-template id. |

All set in the droplet env file (`~/ops-runner/env`, sourced by `deploy.sh`) — **not
committed**. Staging and prod use **different** `LINEAR_TEAM_ID`s.

## Dependencies

Add `@linear/sdk` to `ops-runner/package.json`. ops-runner-only — the Next app's
`tsconfig.json`/`.vercelignore` already exclude `ops-runner`, so this does not touch
the Next bundle.

## Error handling

- Unconfigured (`getLinearClient()` with missing env) → throws a clear, non-leaking
  message; `isLinearConfigured()` lets callers check first.
- Linear API errors propagate to the caller (the script logs them). When routes/jobs
  are added later they wrap these in the standard `{success,data,error}` envelope /
  `background_jobs` record.
- `completeIssue` throws a clear error if no `completed`-type state exists for the team
  (misconfigured workflow) rather than silently no-op'ing.

## Testing

Jest, in `ops-runner/src/__tests__/`, **no network**:

- **`linear.test.ts`** — inject a mocked `client`:
  - `createCampaignProject` calls `createProject` with `teamIds: [defaultTeam]` and the
    default `templateId` when omitted, and with overrides when provided.
  - `completeIssue` resolves a `completed`-type state and calls `updateIssue` with its
    id; throws when no completed state exists.
  - `createIssue` passes `parentId`/`projectId` through.
  - `findProjectIssue` returns the matching issue and `null` when absent.
  - `isLinearConfigured()` true/false cases; unconfigured `getLinearClient()` throws.

The **smoke script is the manual E2E** against real Linear (needs the env values +
the sandbox team).

## Documentation

- Create **`docs/features/campaign-ops/architecture.md`** (Status: Planned → Complete when the
  code lands) — the umbrella architecture doc for the whole Campaign Ops feature set.
  Linear is its first integration section; PostHog / Slack / Attio / Drive append as
  they land. Register it in `docs/README.md` per the architecture-doc SOP.
  Include a Mermaid diagram (ops-runner → Linear client singleton → Linear workspace)
  and note the "memoized client singleton + injected-deps service" pattern shared
  across campaign-ops integrations.
- `deploy.md`: add the three droplet env vars and the setup step (create a service/bot
  user + API key; author the "Simple Campaign Template"; copy the team + template ids;
  point staging at a sandbox team).

## Rollout / setup checklist (operator)

1. Linear: create (or choose) a **service/bot user**; generate a **personal API key**
   → `LINEAR_API_KEY`.
2. Author the **"Simple Campaign Template"** project template in Linear; copy its
   template id → `LINEAR_CAMPAIGN_TEMPLATE_ID`.
3. Copy the **Growth team id** → `LINEAR_TEAM_ID` (prod). For staging, create/choose a
   **sandbox team** and use its id there.
4. Put all three in the droplet env; run the smoke script to verify (check the printed
   project URL shows the template's milestones + issues).

## Risks & mitigations

- **Template API drift** — Linear's `templateId` support is verified now; the smoke
  script is the ongoing guard that instantiation still produces milestones + issues.
- **Writes hit the shared prod workspace from staging** — mitigated by a separate
  staging `LINEAR_TEAM_ID` (sandbox team); documented in `deploy.md`.
- **`@linear/sdk` bundle size** — acceptable for a backend service; isolated to
  ops-runner.
- **Workflow-state assumptions** (`completeIssue`) — we resolve the `completed`-type
  state at runtime rather than hard-coding a state id, so it works across teams; throws
  clearly if a team has no completed state.
