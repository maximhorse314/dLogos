# Resend Phase 3 — Auto-provisioning on Deploy + Maintainer Guardrails — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run `bootstrap-resend` automatically on the prod ops-runner deploy, gate the Resend registry with the existing ops-runner CI, and ship maintainer guardrails — no new workflow, no workspace scan.

**Architecture:** A prod-only, best-effort step appended to `ops-runner/deploy/deploy.sh` (run by the existing `deploy-ops-runner.yml` on push→`main`) invokes the existing `bootstrap-resend` (properties+events create-if-missing; globals cache-first via `ensureSegment`, accepting rare dups). A registry-validation Jest test in the ops-runner suite is enforced by the existing `ci-ops-runner.yml`. Automations/templates stay marketing-owned, declared in the registry and surfaced via a maintainer guide + a deploy reminder log.

**Tech Stack:** TypeScript, ops-runner (tsx + Jest, CommonJS), bash (`deploy.sh`), GitHub Actions (existing), Resend SDK 6.5.2, Supabase service-role client.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-06-25-resend-phase3-provisioning-design.md`.
- **Single shared Resend workspace** (testnet + prod). `resend_segments` is a per-env rebuildable cache. **Only the prod deploy provisions; staging is manual.**
- **No workspace scan, no by-name reconcile, no programmatic automations/templates.** Segments stay cache-first → create-on-miss (`ensureSegment`); rare cold-cache dups are accepted and resolved by humans.
- **New properties/events/segments (incl. globals) are defined in the registry `constants/resend/` ONLY** — never a migration, never a manual dashboard create.
- **Worker imports the registry via `../shared` (relative), never `@/`.** `constants/resend` stays pure TS.
- **TDD where there's logic.** Keep `cd ops-runner && npm test` + `npm run typecheck` green before each commit. Worker tests in `ops-runner/src/__tests__/`.
- **The deploy provisioning step is non-fatal** — it must never fail the ops-runner deploy or trip the health gate.
- **`resend` SDK stays `6.5.2`** (matches the Next app; pinned in Phase 2).

---

## File Structure

- `ops-runner/src/__tests__/resendRegistry.test.ts` — **new** registry-validation test (gated by `ci-ops-runner.yml`).
- `constants/resend/__tests__/registry.test.ts` — **deleted** (ungated Next-side duplicate; superseded by the gated ops-runner test).
- `constants/resend/automations.ts` — **new** declaration of marketing-owned base automations/templates.
- `constants/resend/index.ts` — re-export `./automations`.
- `ops-runner/src/scripts/bootstrap-resend.ts` — add the automations/templates reminder log.
- `ops-runner/deploy/deploy.sh` — add the prod-only, non-fatal bootstrap step.
- `docs/runbooks/resend-maintainers.md` — **new** maintainer guide.
- `CI.md`, `deploy.md`, `docs/archive/resend/architecture.md`, `docs/tech-debt.md` — doc updates.

---

## Task 1: Registry-validation test in ops-runner (gated) + remove the Next-side duplicate

**Files:**
- Create: `ops-runner/src/__tests__/resendRegistry.test.ts`
- Delete: `constants/resend/__tests__/registry.test.ts`

**Interfaces:**
- Consumes: `CONTACT_PROPERTIES`, `PHASE1_PROPERTY_DEFS`, `GLOBAL_SEGMENTS`, `DYNAMIC_SEGMENTS`, `EVENT_REGISTRY`, `RESEND_EVENTS`, type `SupporterPayload` — all via `../shared`.

- [ ] **Step 1: Write the test (it IS the deliverable; TDD-style — it must pass against the current registry)**

Create `ops-runner/src/__tests__/resendRegistry.test.ts`:

```ts
import {
  CONTACT_PROPERTIES,
  PHASE1_PROPERTY_DEFS,
  GLOBAL_SEGMENTS,
  DYNAMIC_SEGMENTS,
  EVENT_REGISTRY,
  RESEND_EVENTS,
} from "../shared";
import type { SupporterPayload } from "../shared";

const SAMPLE: SupporterPayload = {
  email: "a@b.com",
  firstName: "Mike",
  lastName: "Saylor",
  displayName: "Mike S.",
  userId: "u1",
  occurredAt: "2026-06-24T00:00:00.000Z",
  guest: { slug: "michael-saylor-ab12cd", name: "Michael Saylor" },
  podcast: { slug: "joe-rogan-experience", name: "Joe Rogan Experience" },
};

describe("resend registry", () => {
  it("has unique, valid property defs", () => {
    const keys = CONTACT_PROPERTIES.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of CONTACT_PROPERTIES) {
      expect(["string", "number"]).toContain(p.type);
      expect(p.key).toMatch(/^[a-z0-9_]{1,50}$/);
    }
  });

  it("PHASE1_PROPERTY_DEFS is a non-empty subset of the catalog", () => {
    const catalog = new Set(CONTACT_PROPERTIES.map((p) => p.key));
    for (const p of PHASE1_PROPERTY_DEFS) expect(catalog.has(p.key)).toBe(true);
    expect(PHASE1_PROPERTY_DEFS.length).toBe(7);
  });

  it("has unique global segment keys AND names", () => {
    const keys = Object.values(GLOBAL_SEGMENTS).map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    const names = Object.values(GLOBAL_SEGMENTS).map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("dynamic segment descriptors are deterministic", () => {
    for (const make of Object.values(DYNAMIC_SEGMENTS)) {
      expect(make(SAMPLE)).toEqual(make(SAMPLE));
    }
  });

  it("every event references only valid events, segments + property keys", () => {
    const knownEvents = new Set<string>(Object.values(RESEND_EVENTS));
    const propCatalog = new Set(CONTACT_PROPERTIES.map((p) => p.key));
    const globalKeys = new Set(Object.values(GLOBAL_SEGMENTS).map((s) => s.key));
    for (const [name, entry] of Object.entries(EVENT_REGISTRY)) {
      expect(knownEvents.has(name)).toBe(true);
      expect(entry.resendEvent).toBe(name);
      for (const g of entry.globalSegments) expect(globalKeys.has(g.key)).toBe(true);
      for (const k of entry.dynamicSegments) expect(DYNAMIC_SEGMENTS[k]).toBeDefined();
      for (const key of Object.keys(entry.properties(SAMPLE))) expect(propCatalog.has(key)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run it — expect PASS (it validates the existing registry)**

Run: `cd ops-runner && npx jest resendRegistry`
Expected: PASS (5 tests). If any FAIL, the registry has a real defect — fix the registry, not the test.

- [ ] **Step 3: Delete the ungated Next-side duplicate**

Run: `git rm constants/resend/__tests__/registry.test.ts`
(The ops-runner test supersedes it and is the one actually gated by CI. No prod code imports it.)

- [ ] **Step 4: Verify both suites + typecheck**

Run: `cd ops-runner && npm test && npm run typecheck`
Expected: PASS (incl. the new test). Then `npx tsc --noEmit` (Next) — expect clean (deleting a test file changes nothing for the app build).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/__tests__/resendRegistry.test.ts
git rm constants/resend/__tests__/registry.test.ts
git commit -m "test(resend): registry-validation test in ops-runner (ci-ops-runner gate); drop ungated Next dup"
```

---

## Task 2: Declare marketing-owned automations/templates + bootstrap reminder log

**Files:**
- Create: `constants/resend/automations.ts`
- Modify: `constants/resend/index.ts`
- Modify: `ops-runner/src/scripts/bootstrap-resend.ts`
- Modify: `ops-runner/src/__tests__/resendRegistry.test.ts` (add one assertion)

**Interfaces:**
- Produces: `interface AutomationDecl { key: string; triggerEvent: string; purpose: string }`, `BASE_AUTOMATIONS: AutomationDecl[]` (exported from `constants/resend`, reachable via `../shared`).

- [ ] **Step 1: Write the failing assertion first (in the registry test)**

Add to `ops-runner/src/__tests__/resendRegistry.test.ts` — import `BASE_AUTOMATIONS` from `../shared` (add to the existing import) and a new test inside the `describe`:

```ts
  it("base automations reference valid events", () => {
    const events = new Set<string>(Object.values(RESEND_EVENTS));
    expect(BASE_AUTOMATIONS.length).toBeGreaterThan(0);
    for (const a of BASE_AUTOMATIONS) {
      expect(events.has(a.triggerEvent)).toBe(true);
      expect(a.key).toMatch(/^[a-z0-9_]+$/);
    }
  });
```

- [ ] **Step 2: Run it — expect FAIL (module/export missing)**

Run: `cd ops-runner && npx jest resendRegistry -t "base automations"`
Expected: FAIL — `BASE_AUTOMATIONS` is not exported from `../shared`.

- [ ] **Step 3: Create the declaration**

`constants/resend/automations.ts`:

```ts
import { RESEND_EVENTS } from "./events";

/**
 * Base automations + email templates the marketing/outreach team creates in the Resend
 * dashboard. The system does NOT create these (see docs/runbooks/resend-maintainers.md);
 * they are declared here so the registry stays the single source of truth, and
 * bootstrap-resend logs them as a reminder. Per-event phases extend this list.
 */
export interface AutomationDecl {
  /** Stable slug for the automation (lowercase/underscores). */
  key: string;
  /** The custom event that triggers it (must be a RESEND_EVENTS value). */
  triggerEvent: string;
  /** What the email should do — guidance for marketing. */
  purpose: string;
}

export const BASE_AUTOMATIONS: AutomationDecl[] = [
  {
    key: "campaign_voted_welcome",
    triggerEvent: RESEND_EVENTS.CAMPAIGN_VOTED,
    purpose: "Thank a supporter for voting and point them back to the nomination they backed.",
  },
];
```

- [ ] **Step 4: Re-export it**

In `constants/resend/index.ts`, add after the existing exports:

```ts
export * from "./automations";
```

- [ ] **Step 5: Run the assertion — expect PASS**

Run: `cd ops-runner && npx jest resendRegistry`
Expected: PASS (all incl. the new "base automations" test).

- [ ] **Step 6: Add the reminder log to `bootstrap-resend`**

In `ops-runner/src/scripts/bootstrap-resend.ts`: add `BASE_AUTOMATIONS` to the `../shared` import, and at the end of `main()` (after the existing `[provision] done …` summary log) add:

```ts
  console.log(
    "[provision] reminder — ensure these automations/templates exist in the Resend dashboard " +
      "(marketing-owned; NOT created by this script):"
  );
  for (const a of BASE_AUTOMATIONS) {
    console.log(`  - ${a.key} (on ${a.triggerEvent}): ${a.purpose}`);
  }
```

- [ ] **Step 7: Typecheck + full worker suite**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: PASS. Then `npx tsc --noEmit` (Next) — clean (the new constant is pure TS).

- [ ] **Step 8: Commit**

```bash
git add constants/resend/automations.ts constants/resend/index.ts ops-runner/src/scripts/bootstrap-resend.ts ops-runner/src/__tests__/resendRegistry.test.ts
git commit -m "feat(resend): declare marketing-owned base automations/templates + bootstrap reminder"
```

---

## Task 3: Prod-only, non-fatal bootstrap step in `deploy.sh`

**Files:**
- Modify: `ops-runner/deploy/deploy.sh` (insert after `pm2 save`, before the `# 6. Health gate` block)

**Interfaces:**
- Consumes: the env sourced earlier in `deploy.sh` (`RESEND_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and `BRANCH` (`main` for prod, `develop` for staging).

- [ ] **Step 1: Insert the provisioning step**

In `ops-runner/deploy/deploy.sh`, immediately **after**:

```bash
pm2 startOrReload ops-runner/ecosystem.config.cjs --update-env
pm2 save
```

and **before** the `# 6. Health gate` comment, insert:

```bash
# 5.5 Provision the Resend registry (PROD ONLY; best-effort, never fails the deploy).
#     Single shared Resend workspace → only the prod deploy provisions; staging is
#     provisioned manually. Uses RESEND_API_KEY + SUPABASE_* from the env sourced above.
if [[ "$BRANCH" == "main" ]]; then
  echo "==> Provisioning Resend registry (bootstrap-resend)"
  ( cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts ) \
    || echo "[deploy] bootstrap-resend failed (non-fatal) — Resend definitions may be stale until the next deploy or a manual run"
fi
```

(The `|| echo` keeps it non-fatal under `set -e`. The subshell `cd ops-runner` makes the script's relative `../shared` imports and `node_modules` resolve; the symlinked root `node_modules` from step 3 also covers it.)

- [ ] **Step 2: Sanity-check the script**

Run: `bash -n ops-runner/deploy/deploy.sh`
Expected: no syntax errors. If `shellcheck` is available: `shellcheck ops-runner/deploy/deploy.sh` (pre-existing warnings OK; no new errors from the added block). Do NOT execute `deploy.sh` or `bootstrap-resend.ts` here — provisioning runs against the live workspace only on a real prod deploy / the testnet E2E.

- [ ] **Step 3: Commit**

```bash
git add ops-runner/deploy/deploy.sh
git commit -m "feat(resend): provision Resend on prod ops-runner deploy (prod-only, non-fatal)"
```

---

## Task 4: Maintainer guide + docs (CI.md, deploy.md, architecture, tech-debt)

**Files:**
- Create: `docs/runbooks/resend-maintainers.md`
- Modify: `CI.md`, `deploy.md`, `docs/archive/resend/architecture.md`, `docs/tech-debt.md`

- [ ] **Step 1: Create the maintainer guide**

Create `docs/runbooks/resend-maintainers.md` with exactly this content:

```markdown
# Resend maintainers guide (marketing / outreach)

## How dLogos drives Resend (read me first)
Contacts, their properties, the segments people land in, and the custom events (e.g.
`campaign.voted`) are all driven **automatically** by what people do on dLogos. These
definitions live in our code (a registry) and our backend creates them in Resend for you.
The backend is the source of truth — Resend mirrors it.

## Your job — automations & email templates
- You own the messaging layer. Create and edit **automations** and **email templates** in the
  dashboard freely.
- Trigger automations off our existing **events** and target our existing **segments** (e.g.
  "All Voters"). Use what's already there.

## The automations & email templates we expect you to build
One automation (with its email template) per supporter event. **Live today: `campaign.voted`.**
The rest activate as each feature ships — we'll tell you when an event starts firing. (This list
mirrors `BASE_AUTOMATIONS` in our registry, the source of truth.)

| Automation | Triggers on event | What the email does |
|---|---|---|
| `campaign_voted_welcome` | `campaign.voted` *(live)* | Thank a supporter for voting; point them back to the nomination. |
| `campaign_boosted_thanks` | `campaign.boosted` | Thank a supporter for boosting (crowdfunding); confirm their contribution. |
| `campaign_shared_thanks` | `campaign.shared` | Thank a supporter for sharing; nudge them to invite others. |
| `comment_added_ack` | `comment.added` | Acknowledge a comment; invite them back into the discussion. |
| `question_asked_ack` | `question.asked` | Acknowledge a submitted question; note it may be asked on the show. |
| `topic_suggested_ack` | `topic.suggested` | Acknowledge a suggested topic; encourage further input. |
| `newsletter_subscribed_welcome` | `newsletter.subscribed` | Welcome a new subscriber; set expectations. |
| `milestone_reached_celebrate` | `milestone.reached` | Celebrate a campaign milestone with the supporters who reached it. |

## Never hand-create these — file an engineering ticket instead
- Do **not** manually create **contact properties, events, or segments — including global
  segments.** A manual one isn't in our registry, so the system won't know about it, it can
  diverge or break the sync, and it can cause duplicates.
- Need a new property, event, or segment for your automation/template? **File a ticket for
  engineering.** They add it to the registry; the system provisions it into Resend on the next
  deploy. Then you wire your automation/template to it.

## Duplicates (rare)
- Resend allows two segments to share a name, so a rare duplicate segment can appear from a
  deploy edge case. If you see two segments with the same name, **don't delete one blindly** —
  an automation or our sync may point at a specific one. **Flag engineering** to confirm which is
  the live one; they'll tell you which to keep and you remove the extra.

## In short
You build the emails and the flows; engineering (via the registry) owns the data shapes. When in
doubt about properties / events / segments — **ticket, don't click**.
```

- [ ] **Step 2: Update `CI.md`**

In `CI.md`, in the Workflows table row for `ci-ops-runner.yml` (or just below it), note that it now also enforces the **Resend registry-validation test** (`ops-runner/src/__tests__/resendRegistry.test.ts`) — its existing `constants/**` path filter already covers `constants/resend`, so no new workflow and nothing to sync. (Add one concise sentence; don't restructure the file.)

- [ ] **Step 3: Update `deploy.md`**

In `deploy.md`, in the ops-runner section, add a concise note covering:
- The **prod** `deploy.sh` now runs `bootstrap-resend` after the PM2 reload (prod only, best-effort/non-fatal) — so the Resend registry self-provisions on every merge to `main`. Staging is **not** provisioned automatically (single shared workspace; run `bootstrap-resend` manually for testnet).
- **Go-live:** before the first prod run, delete any test segments created during testnet debugging from the shared Resend workspace, so prod's first provision creates the globals cleanly (no duplicates).
- **Adding a new global segment:** add it to `GLOBAL_SEGMENTS` in `constants/resend/segments.ts` (registry — never a migration, never a manual dashboard create); the next prod deploy provisions it.

- [ ] **Step 4: Update the architecture doc**

In `docs/archive/resend/architecture.md`: in the phasing/provisioning notes, state that **provisioning auto-runs on the prod ops-runner deploy** (via `deploy.sh` → `bootstrap-resend`), segments stay cache-first (accept rare dups), and **link the maintainer guide** (`docs/runbooks/resend-maintainers.md`). Keep it brief (the doc has a hard brevity rule).

- [ ] **Step 5: Update `docs/tech-debt.md`**

In the Resend section: mark the **Phase-3 deploy/provisioning step** as done (auto-runs on prod deploy; registry test gated by `ci-ops-runner`). Keep as **deferred**: the full paginated by-name reconcile and the dynamic per-nomination segment drift reconcile (only needed if cold-cache dups become a problem at scale). Note the accepted cold-cache-dup trade-off.

- [ ] **Step 6: Commit**

```bash
git add docs/runbooks/resend-maintainers.md CI.md deploy.md docs/archive/resend/architecture.md docs/tech-debt.md
git commit -m "docs(resend): maintainer guide + Phase 3 provisioning/CI notes"
```

---

## Task 5: Full verification

**Files:** none (verification only).

- [ ] **Step 1: Worker suite + typecheck**

Run: `cd ops-runner && npm test && npm run typecheck`
Expected: all PASS (incl. `resendRegistry` with the automations assertion).

- [ ] **Step 2: Next typecheck + build**

Run: `npx tsc --noEmit && npm run build`
Expected: PASS (the deleted Next test + the new pure-TS constant change nothing for the app build).

- [ ] **Step 3: Confirm the registry test is actually gated**

Confirm `ci-ops-runner.yml`'s `paths:` still includes `constants/**` and `ops-runner/**` (it does today) so a `constants/resend` change triggers the test. No edit expected; report the confirmation.

- [ ] **Step 4: Confirm deploy.sh wiring**

Re-read the inserted block: provisioning is inside `if [[ "$BRANCH" == "main" ]]`, before the health gate, and `|| echo` makes it non-fatal. `bash -n ops-runner/deploy/deploy.sh` passes.

- [ ] **Step 5: No stray references**

Run: `grep -rn "registry.test" constants | grep -v node_modules` → expect no matches (Next-side test removed). Report.

---

## Out of scope (later)
- Paginated by-name segment reconcile / scan; dynamic per-nomination drift reconcile (deferred tech-debt).
- Programmatic automations/templates creation (marketing-owned, dashboard).
- The testnet **E2E** (separate, after this lands) — incl. empirically verifying Resend's duplicate-segment-name behavior; if create errors-with-id, fold in a create-then-adopt optimization later.
- Phase 4+ per-event wiring + `supporter_type`/`total_*`; final prod backfill + `WORKER_API_KEY`→`OPS_RUNNER_API_KEY` rename.
