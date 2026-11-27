# ops-runner ↔ Linear Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give ops-runner a Linear client singleton + injected-deps helpers so it can create a campaign project from a template and inject issues/sub-issues/comments/state changes.

**Architecture:** A flat `services/linear/` with a memoized `LinearClient` singleton (mirrors `services/supabase.ts` / `services/googleWorkspace/`) and thin injected-deps helper functions (mirrors `services/resend/`). No HTTP routes or background jobs — a service surface + a real-API smoke script. Unit tests inject a mocked client and run with no network.

**Tech Stack:** TypeScript, `@linear/sdk` (official Linear GraphQL SDK), Jest, tsx. ops-runner is a standalone CommonJS npm project.

## Global Constraints

- Work **inside `ops-runner/`**; run all commands there. It is excluded from the Next app's `tsconfig.json`/`.vercelignore` — never import ops-runner code from the Next app.
- `@linear/sdk` goes in `ops-runner/package.json` **only**.
- Secrets load from the droplet env via `config.ts`'s `optional()` helper; **nothing committed**. New env vars: `LINEAR_API_KEY`, `LINEAR_TEAM_ID`, `LINEAR_CAMPAIGN_TEMPLATE_ID`.
- Memoized singleton throws a clear, non-leaking error when unconfigured (mirror `supabase.ts`).
- Helpers take `deps: { client }` and never call the singleton internally (so tests inject a mock).
- Env-gate staging vs prod by pointing `LINEAR_TEAM_ID` at a **separate (sandbox) team** — no boolean flag.
- No HTTP routes / background jobs this phase (no caller). Keep the surface additive.
- TDD: failing test first; keep `npm test` + `npm run typecheck` green; commit frequently.
- Spec: `docs/superpowers/specs/2026-07-02-ops-runner-linear-integration-design.md`.

---

### Task 1: Linear client singleton, config, dependency, types

**Files:**
- Modify: `ops-runner/package.json` (add `@linear/sdk`)
- Modify: `ops-runner/src/config.ts:19-20` (add three linear fields after the google fields)
- Modify: `ops-runner/.env.example` (add three linear vars)
- Create: `ops-runner/src/services/linear/types.ts`
- Create: `ops-runner/src/services/linear/client.ts`
- Test: `ops-runner/src/__tests__/linearClient.test.ts`

**Interfaces:**
- Produces: `getLinearClient(): LinearClient`, `isLinearConfigured(): boolean` (from `client.ts`); `LinearDeps { client: LinearClient }`, `CampaignProject { id; url; name }`, `IssueRef { id; identifier; url; title }` (from `types.ts`). `config.linearApiKey`, `config.linearTeamId`, `config.linearCampaignTemplateId` (string | null).

- [ ] **Step 1: Install the SDK**

Run (from `ops-runner/`):
```bash
npm install @linear/sdk
```
Expected: `@linear/sdk` added to `dependencies` in `ops-runner/package.json`; `package-lock.json` updated.

- [ ] **Step 2: Add config fields**

In `ops-runner/src/config.ts`, add after line 20 (`googleSharedDriveId: optional("GOOGLE_SHARED_DRIVE_ID"),`):
```ts
  linearApiKey: optional("LINEAR_API_KEY"),
  linearTeamId: optional("LINEAR_TEAM_ID"),
  linearCampaignTemplateId: optional("LINEAR_CAMPAIGN_TEMPLATE_ID"),
```

- [ ] **Step 3: Add `.env.example` entries**

Append to `ops-runner/.env.example`:
```bash

# Linear (campaign ops) — https://linear.app API key of a service/bot user. Empty = Linear disabled.
LINEAR_API_KEY=
# Default team new campaign projects are created under (Growth in prod; a sandbox team in staging).
LINEAR_TEAM_ID=
# The "Simple Campaign Template" project-template id.
LINEAR_CAMPAIGN_TEMPLATE_ID=
```

- [ ] **Step 4: Create `types.ts`**

Create `ops-runner/src/services/linear/types.ts`:
```ts
import type { LinearClient } from "@linear/sdk";

export interface LinearDeps {
  client: LinearClient;
}

export interface CampaignProject {
  id: string;
  url: string;
  name: string;
}

export interface IssueRef {
  id: string;
  identifier: string;
  url: string;
  title: string;
}
```

- [ ] **Step 5: Write the failing test for the client singleton**

Create `ops-runner/src/__tests__/linearClient.test.ts`:
```ts
describe("linear client", () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...OLD_ENV };
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  it("isLinearConfigured is false without key and team", () => {
    delete process.env.LINEAR_API_KEY;
    delete process.env.LINEAR_TEAM_ID;
    const { isLinearConfigured } = require("../services/linear/client");
    expect(isLinearConfigured()).toBe(false);
  });

  it("isLinearConfigured is true with key and team", () => {
    process.env.LINEAR_API_KEY = "lin_key";
    process.env.LINEAR_TEAM_ID = "team_1";
    const { isLinearConfigured } = require("../services/linear/client");
    expect(isLinearConfigured()).toBe(true);
  });

  it("getLinearClient throws a clear error when unconfigured", () => {
    delete process.env.LINEAR_API_KEY;
    const { getLinearClient } = require("../services/linear/client");
    expect(() => getLinearClient()).toThrow(/LINEAR_API_KEY/);
  });

  it("getLinearClient returns a memoized instance when configured", () => {
    process.env.LINEAR_API_KEY = "lin_key";
    const { getLinearClient } = require("../services/linear/client");
    expect(getLinearClient()).toBe(getLinearClient());
  });
});
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `npm test -- linearClient`
Expected: FAIL — cannot find module `../services/linear/client`.

- [ ] **Step 7: Implement `client.ts`**

Create `ops-runner/src/services/linear/client.ts`:
```ts
import { LinearClient } from "@linear/sdk";
import { config } from "../../config";

let client: LinearClient | null = null;

// True only when both the API key and a default team are configured.
export function isLinearConfigured(): boolean {
  return Boolean(config.linearApiKey && config.linearTeamId);
}

// Memoized singleton (mirrors services/supabase.ts). The LinearClient constructor
// does no network I/O; it just stores the key and lazily authenticates per request.
export function getLinearClient(): LinearClient {
  if (client) return client;
  if (!config.linearApiKey) {
    throw new Error("Linear not configured: set LINEAR_API_KEY");
  }
  client = new LinearClient({ apiKey: config.linearApiKey });
  return client;
}
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `npm test -- linearClient`
Expected: PASS (4 tests).

- [ ] **Step 9: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 10: Commit**

```bash
git add ops-runner/package.json ops-runner/package-lock.json ops-runner/src/config.ts ops-runner/.env.example ops-runner/src/services/linear/types.ts ops-runner/src/services/linear/client.ts ops-runner/src/__tests__/linearClient.test.ts
git commit -m "feat(ops-runner): Linear client singleton + config + @linear/sdk"
```

---

### Task 2: Project + issue creation helpers

**Files:**
- Create: `ops-runner/src/services/linear/index.ts`
- Test: `ops-runner/src/__tests__/linear.test.ts`

**Interfaces:**
- Consumes: `LinearDeps`, `CampaignProject`, `IssueRef` (Task 1 `types.ts`); `config.linearTeamId`, `config.linearCampaignTemplateId`.
- Produces:
  - `createCampaignProject(deps, { name, teamId?, templateId?, description? }): Promise<CampaignProject>`
  - `createIssue(deps, { title, teamId?, projectId?, parentId?, description?, assigneeId? }): Promise<IssueRef>`
  - Re-exports `getLinearClient`, `isLinearConfigured`, and the three types.

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/linear.test.ts`:
```ts
// Deterministic config so default team/template resolution is testable without env.
jest.mock("../config", () => ({
  config: { linearTeamId: "team-default", linearCampaignTemplateId: "tpl-default" },
}));

import type { LinearClient } from "@linear/sdk";
import { createCampaignProject, createIssue } from "../services/linear";
import type { LinearDeps } from "../services/linear/types";

function depsWith(overrides: Record<string, unknown>): LinearDeps {
  return { client: overrides as unknown as LinearClient };
}

describe("createCampaignProject", () => {
  it("uses default team + template from config and returns the project", async () => {
    const createProject = jest.fn().mockResolvedValue({
      project: Promise.resolve({ id: "p1", url: "https://linear.app/p1", name: "Camp" }),
    });
    const res = await createCampaignProject(depsWith({ createProject }), { name: "Camp" });
    expect(createProject).toHaveBeenCalledWith({
      name: "Camp",
      teamIds: ["team-default"],
      templateId: "tpl-default",
    });
    expect(res).toEqual({ id: "p1", url: "https://linear.app/p1", name: "Camp" });
  });

  it("honors explicit teamId, templateId, and description overrides", async () => {
    const createProject = jest.fn().mockResolvedValue({
      project: Promise.resolve({ id: "p2", url: "u2", name: "Camp2" }),
    });
    await createCampaignProject(depsWith({ createProject }), {
      name: "Camp2",
      teamId: "t2",
      templateId: "tpl2",
      description: "desc",
    });
    expect(createProject).toHaveBeenCalledWith({
      name: "Camp2",
      teamIds: ["t2"],
      templateId: "tpl2",
      description: "desc",
    });
  });

  it("throws when createProject returns no project", async () => {
    const createProject = jest.fn().mockResolvedValue({ project: Promise.resolve(undefined) });
    await expect(
      createCampaignProject(depsWith({ createProject }), { name: "X" })
    ).rejects.toThrow(/no project/);
  });
});

describe("createIssue", () => {
  it("creates an issue with defaults and passes parent/project through", async () => {
    const createIssueFn = jest.fn().mockResolvedValue({
      issue: Promise.resolve({ id: "i1", identifier: "GRO-1", url: "iurl", title: "Sub" }),
    });
    const res = await createIssue(depsWith({ createIssue: createIssueFn }), {
      title: "Sub",
      projectId: "p1",
      parentId: "parent1",
    });
    expect(createIssueFn).toHaveBeenCalledWith({
      title: "Sub",
      teamId: "team-default",
      projectId: "p1",
      parentId: "parent1",
    });
    expect(res).toEqual({ id: "i1", identifier: "GRO-1", url: "iurl", title: "Sub" });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- __tests__/linear.test`
Expected: FAIL — cannot find module `../services/linear` (no `index.ts`).

- [ ] **Step 3: Implement `index.ts` (project + issue helpers)**

Create `ops-runner/src/services/linear/index.ts`:
```ts
import { config } from "../../config";
import type { LinearDeps, CampaignProject, IssueRef } from "./types";

export { getLinearClient, isLinearConfigured } from "./client";
export type { LinearDeps, CampaignProject, IssueRef } from "./types";

// Create a campaign project from the "Simple Campaign Template". Instantiating a
// Linear project template creates the project WITH its predefined milestones + issues.
export async function createCampaignProject(
  deps: LinearDeps,
  args: { name: string; teamId?: string; templateId?: string; description?: string }
): Promise<CampaignProject> {
  const teamId = args.teamId ?? config.linearTeamId;
  if (!teamId) throw new Error("Linear team not configured: set LINEAR_TEAM_ID or pass teamId");
  const templateId = args.templateId ?? config.linearCampaignTemplateId ?? undefined;

  const payload = await deps.client.createProject({
    name: args.name,
    teamIds: [teamId],
    ...(templateId ? { templateId } : {}),
    ...(args.description ? { description: args.description } : {}),
  });
  const project = await payload.project;
  if (!project) throw new Error("Linear createProject returned no project");
  return { id: project.id, url: project.url, name: project.name };
}

// Create an issue (or sub-issue via parentId) — foundation for injected work
// (e.g. "Review FAN_NAME's video" under the Post Launch issue).
export async function createIssue(
  deps: LinearDeps,
  args: {
    title: string;
    teamId?: string;
    projectId?: string;
    parentId?: string;
    description?: string;
    assigneeId?: string;
  }
): Promise<IssueRef> {
  const teamId = args.teamId ?? config.linearTeamId;
  if (!teamId) throw new Error("Linear team not configured: set LINEAR_TEAM_ID or pass teamId");

  const payload = await deps.client.createIssue({
    title: args.title,
    teamId,
    ...(args.projectId ? { projectId: args.projectId } : {}),
    ...(args.parentId ? { parentId: args.parentId } : {}),
    ...(args.description ? { description: args.description } : {}),
    ...(args.assigneeId ? { assigneeId: args.assigneeId } : {}),
  });
  const issue = await payload.issue;
  if (!issue) throw new Error("Linear createIssue returned no issue");
  return { id: issue.id, identifier: issue.identifier, url: issue.url, title: issue.title };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- __tests__/linear.test`
Expected: PASS.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/services/linear/index.ts ops-runner/src/__tests__/linear.test.ts
git commit -m "feat(ops-runner): Linear createCampaignProject + createIssue helpers"
```

---

### Task 3: Find issue, complete issue, add comment helpers

**Files:**
- Modify: `ops-runner/src/services/linear/index.ts` (append three helpers)
- Modify: `ops-runner/src/__tests__/linear.test.ts` (append three describe blocks)

**Interfaces:**
- Consumes: `LinearDeps`, `IssueRef`, `config.linearTeamId`.
- Produces:
  - `findProjectIssue(deps, projectId, name): Promise<IssueRef | null>`
  - `completeIssue(deps, { issueId, teamId? }): Promise<void>`
  - `addComment(deps, issueId, body): Promise<void>`

- [ ] **Step 1: Write the failing tests (append to `linear.test.ts`)**

Add these imports to the existing import line: change
`import { createCampaignProject, createIssue } from "../services/linear";`
to
`import { createCampaignProject, createIssue, findProjectIssue, completeIssue, addComment } from "../services/linear";`

Then append:
```ts
describe("findProjectIssue", () => {
  it("returns the case-insensitively matching issue", async () => {
    const issues = jest.fn().mockResolvedValue({
      nodes: [
        { id: "i1", identifier: "GRO-1", url: "u1", title: "Post Launch" },
        { id: "i2", identifier: "GRO-2", url: "u2", title: "Seeding" },
      ],
    });
    const res = await findProjectIssue(depsWith({ issues }), "p1", "seeding");
    expect(issues).toHaveBeenCalledWith({ filter: { project: { id: { eq: "p1" } } } });
    expect(res).toEqual({ id: "i2", identifier: "GRO-2", url: "u2", title: "Seeding" });
  });

  it("returns null when no issue matches", async () => {
    const issues = jest.fn().mockResolvedValue({ nodes: [] });
    expect(await findProjectIssue(depsWith({ issues }), "p1", "Seeding")).toBeNull();
  });
});

describe("completeIssue", () => {
  it("resolves the team's completed state and updates the issue", async () => {
    const workflowStates = jest
      .fn()
      .mockResolvedValue({ nodes: [{ id: "state-done", type: "completed" }] });
    const updateIssue = jest.fn().mockResolvedValue({});
    await completeIssue(depsWith({ workflowStates, updateIssue }), { issueId: "i2", teamId: "t9" });
    expect(workflowStates).toHaveBeenCalledWith({
      filter: { team: { id: { eq: "t9" } }, type: { eq: "completed" } },
    });
    expect(updateIssue).toHaveBeenCalledWith("i2", { stateId: "state-done" });
  });

  it("throws when the team has no completed state", async () => {
    const workflowStates = jest.fn().mockResolvedValue({ nodes: [] });
    const updateIssue = jest.fn();
    await expect(
      completeIssue(depsWith({ workflowStates, updateIssue }), { issueId: "i2", teamId: "t9" })
    ).rejects.toThrow(/completed workflow state/);
    expect(updateIssue).not.toHaveBeenCalled();
  });
});

describe("addComment", () => {
  it("creates a comment on the issue", async () => {
    const createComment = jest.fn().mockResolvedValue({});
    await addComment(depsWith({ createComment }), "i2", "hello");
    expect(createComment).toHaveBeenCalledWith({ issueId: "i2", body: "hello" });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- __tests__/linear.test`
Expected: FAIL — `findProjectIssue`/`completeIssue`/`addComment` are not exported.

- [ ] **Step 3: Implement the three helpers (append to `index.ts`)**

Append to `ops-runner/src/services/linear/index.ts`:
```ts
// Locate an issue by (case-insensitive) title within a project — used to find the
// template's "Seeding" / "Post Launch" issues after instantiation.
export async function findProjectIssue(
  deps: LinearDeps,
  projectId: string,
  name: string
): Promise<IssueRef | null> {
  const conn = await deps.client.issues({ filter: { project: { id: { eq: projectId } } } });
  const target = name.trim().toLowerCase();
  const match = conn.nodes.find((i) => i.title.trim().toLowerCase() === target);
  if (!match) return null;
  return { id: match.id, identifier: match.identifier, url: match.url, title: match.title };
}

// Mark an issue complete. Linear "done" is a workflow state, not a boolean — resolve
// the team's completed-type state at runtime (works across teams) and set it.
export async function completeIssue(
  deps: LinearDeps,
  args: { issueId: string; teamId?: string }
): Promise<void> {
  const teamId = args.teamId ?? config.linearTeamId;
  if (!teamId) throw new Error("Linear team not configured: set LINEAR_TEAM_ID or pass teamId");

  const states = await deps.client.workflowStates({
    filter: { team: { id: { eq: teamId } }, type: { eq: "completed" } },
  });
  const state = states.nodes[0];
  if (!state) throw new Error(`No completed workflow state for team ${teamId}`);
  await deps.client.updateIssue(args.issueId, { stateId: state.id });
}

// Inject info / submit a draft onto a ticket.
export async function addComment(deps: LinearDeps, issueId: string, body: string): Promise<void> {
  await deps.client.createComment({ issueId, body });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- __tests__/linear.test`
Expected: PASS.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/services/linear/index.ts ops-runner/src/__tests__/linear.test.ts
git commit -m "feat(ops-runner): Linear findProjectIssue + completeIssue + addComment"
```

---

### Task 4: Smoke script + architecture doc + deploy env

**Files:**
- Create: `ops-runner/src/scripts/linear-smoke.ts`
- Create: `docs/features/campaign-ops/architecture.md`
- Modify: `docs/README.md` (register the new doc)
- Modify: `deploy.md` (add the three Linear env vars + setup step)
- Modify: the spec header `Status: Planned` → `Status: Complete` in `docs/superpowers/specs/2026-07-02-ops-runner-linear-integration-design.md`

**Interfaces:**
- Consumes: `getLinearClient`, `createCampaignProject`, `findProjectIssue`, `addComment`, `completeIssue` (Tasks 1-3).

- [ ] **Step 1: Create the smoke script**

Create `ops-runner/src/scripts/linear-smoke.ts`:
```ts
import { getLinearClient } from "../services/linear/client";
import {
  createCampaignProject,
  findProjectIssue,
  addComment,
  completeIssue,
} from "../services/linear";

async function main(): Promise<void> {
  const deps = { client: getLinearClient() };
  const name = `ops-runner-smoke ${new Date().toISOString()}`;

  const project = await createCampaignProject(deps, { name });
  console.log("created project:", project.url);

  const seeding = await findProjectIssue(deps, project.id, "Seeding");
  console.log("seeding issue:", seeding);

  if (seeding) {
    await addComment(deps, seeding.id, "Smoke test comment from ops-runner.");
    await completeIssue(deps, { issueId: seeding.id });
    console.log("commented + completed the Seeding issue.");
  } else {
    console.log("no 'Seeding' issue found — check the template's issue names.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Verify the script typechecks (no real run in CI)**

Run: `npm run typecheck`
Expected: no errors. (Do NOT run the script in CI — it needs real env + creates real data. Manual run: `npx tsx src/scripts/linear-smoke.ts` with `LINEAR_*` set and `LINEAR_TEAM_ID` pointed at the sandbox team.)

- [ ] **Step 3: Create the umbrella architecture doc**

Create `docs/features/campaign-ops/architecture.md`:
```markdown
# Campaign Ops — Architecture

**Status:** Planned (Linear integration: Complete)

Campaign Ops makes it simple to detect, launch, and manage podcast campaigns. On an
Airtable candidate being ACCEPTED, ops-runner orchestrates the launch across external
systems. This doc is the umbrella for the whole feature set; each external integration
is a section below. They are delivered as separate specs but share one pattern.

## Design pillars

- **One client-singleton + injected-deps service per external system.** A memoized
  `getXClient()` (mirrors `services/supabase.ts`) plus thin helpers that take
  `deps: { client }` so they unit-test with a mock and no network.
- **Secrets from the droplet env only** (`config.ts` `optional()`), never committed.
- **Environment-gated external writes.** These are single shared systems with no
  staging clone; staging points at a separate destination (a sandbox team/list/drive)
  so it never pollutes prod — no boolean flag.
- **Connections first, orchestration later.** Each integration ships a service surface
  + a real-API smoke script; HTTP routes / background jobs are additive when a caller
  (the ACCEPTED flow) exists.

## Integrations

### Linear (`ops-runner/src/services/linear/`) — Complete

Creates a campaign **project from the "Simple Campaign Template"** (Linear's
`projectCreate({ templateId })` instantiates the template's milestones + issues) and
injects work.

- **`client.ts`** — `getLinearClient()` memoized `LinearClient` singleton;
  `isLinearConfigured()`.
- **`index.ts`** — `createCampaignProject`, `createIssue` (sub-issues via `parentId`),
  `findProjectIssue`, `completeIssue` (resolves the team's `completed`-type workflow
  state), `addComment`.
- **`types.ts`** — `LinearDeps`, `CampaignProject`, `IssueRef`.
- **Env:** `LINEAR_API_KEY`, `LINEAR_TEAM_ID` (sandbox team in staging),
  `LINEAR_CAMPAIGN_TEMPLATE_ID`.
- **Smoke:** `ops-runner/src/scripts/linear-smoke.ts`.

### Slack · PostHog · Attio · Google Drive

Planned — each appends its section here as it lands (same pattern).

## Diagram

\`\`\`mermaid
flowchart LR
  OR[ops-runner] --> LC[getLinearClient singleton]
  LC --> LI[linear/index helpers]
  LI -->|projectCreate templateId| LW[(Linear workspace)]
\`\`\`

## Trade-offs & weaknesses

- Template structure lives in Linear (referenced by id), not in git — fast to author,
  but changes to the template aren't versioned in this repo. The smoke script guards
  that instantiation still yields milestones + issues.
- Single shared workspace: staging isolation depends on the operator setting a sandbox
  `LINEAR_TEAM_ID`.

## Feedback & improvements

- When the ACCEPTED flow is built, wrap these helpers in a `defineBackgroundJob` +
  route; see `docs/tech-debt.md` for the orchestration follow-up.
```

- [ ] **Step 4: Register the doc in the architecture index**

In `docs/README.md`, add a row/link for `campaign-ops.md` following the file's existing list format (match the surrounding entries' style — e.g. a bullet or table row linking `[Campaign Ops](campaign-ops.md)` with a one-line description "Campaign detection/launch/management across Linear, Slack, PostHog, Attio, Drive").

- [ ] **Step 5: Add env vars + setup step to `deploy.md`**

In `deploy.md`, in the ops-runner droplet env section, add the three vars with the same format as the existing `GOOGLE_*` entries, plus a setup note:
```markdown
- `LINEAR_API_KEY` — Linear API key of a service/bot user.
- `LINEAR_TEAM_ID` — default team for campaign projects (Growth in prod; a **sandbox team** in staging so staging never writes into prod campaigns).
- `LINEAR_CAMPAIGN_TEMPLATE_ID` — the "Simple Campaign Template" project-template id.

Setup: create a service/bot user + API key; author the "Simple Campaign Template" in Linear; copy the team id and template id. Point staging's `LINEAR_TEAM_ID` at a sandbox team. Verify with `cd ops-runner && npx tsx src/scripts/linear-smoke.ts`.
```

- [ ] **Step 6: Flip the spec status to Complete**

In `docs/superpowers/specs/2026-07-02-ops-runner-linear-integration-design.md`, change `**Status:** Planned` to `**Status:** Complete`.

- [ ] **Step 7: Full test + typecheck**

Run: `npm test && npm run typecheck` (from `ops-runner/`)
Expected: all tests pass; no type errors.

- [ ] **Step 8: Commit**

```bash
git add ops-runner/src/scripts/linear-smoke.ts docs/features/campaign-ops/architecture.md docs/README.md deploy.md docs/superpowers/specs/2026-07-02-ops-runner-linear-integration-design.md
git commit -m "feat(ops-runner): Linear smoke script + campaign-ops architecture doc"
```

---

## Self-Review

**Spec coverage:**
- Client singleton + `isLinearConfigured` → Task 1. ✅
- `createCampaignProject` (template) → Task 2. ✅
- `createIssue` / sub-issues → Task 2. ✅
- `findProjectIssue`, `completeIssue`, `addComment` → Task 3. ✅
- Config env fields + `.env.example` → Task 1. ✅
- Dependency `@linear/sdk` (ops-runner only) → Task 1. ✅
- Smoke script → Task 4. ✅
- No-network unit tests (all helpers + client) → Tasks 1-3. ✅
- Architecture doc `campaign-ops.md` + README index → Task 4. ✅
- `deploy.md` env vars + setup → Task 4. ✅
- Env-gating via separate staging team → documented in `.env.example` (Task 1) + `deploy.md` + arch doc (Task 4). ✅
- No routes/jobs this phase → respected. ✅

**Placeholder scan:** No TBD/TODO; every code + test step shows full content. ✅

**Type consistency:** `LinearDeps`/`CampaignProject`/`IssueRef` defined in Task 1 and used verbatim in Tasks 2-4. Helper signatures identical between the Interfaces blocks and the implementations (`createCampaignProject`, `createIssue`, `findProjectIssue`, `completeIssue`, `addComment`). Mock shapes (`{ project: Promise.resolve(...) }`, `{ issue: ... }`, `{ nodes: [...] }`) match what the implementations await. ✅
