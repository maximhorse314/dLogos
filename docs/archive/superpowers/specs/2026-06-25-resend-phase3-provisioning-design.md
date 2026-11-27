# Resend Phase 3 — Auto-provisioning on Deploy + Maintainer Guardrails

**Date:** 2026-06-25
**Status:** Approved design, pre-implementation
**Branch:** `feature/resend-phase3-provisioning` (off `develop`)

## Goal

Make the Resend registry **provision itself on prod deploy** so the worker's sync is ready the
moment ops-runner redeploys, keep the registry **validated by an existing CI gate**, and give
the marketing/outreach maintainers **clear guardrails** so they own automations/templates while
never hand-creating the definitions the system owns.

No new workflow, no workspace scan, no programmatic automations/templates. Phase 3 is small and
operational on purpose.

## Phasing (where this fits)

Each phase: branch off `develop` → PR to `develop` → merge → fresh branch off `develop`.

- **Phase 1 / 1.5 / 2 — done.** Registry + helper; E2E-proof scaffolding; the **sync moved into
  ops-runner** (`bootstrap-resend` is the provisioning script, run manually so far).
- **Phase 3 — this spec.** Run `bootstrap-resend` automatically on the **prod** deploy; gate the
  registry with the existing ops-runner CI; ship the maintainer guide.
- **→ E2E test** (after this lands): vote path through ops-runner + provisioning on testnet.
- **Phase 4+ — per-event** (commenting, boosting, …) + `supporter_type`/`total_*`.
- **Final — one-off prod backfill (no events) + rename `WORKER_API_KEY`→`OPS_RUNNER_API_KEY`.**

## Context that shaped this (single shared workspace)

- **One Resend workspace** is shared by testnet + prod (locked). `resend_segments` is a
  **per-env cache** (staging vs prod = different DBs).
- **Resend has no name filter** on `segments.list` (cursor pagination only, 100/page) and
  **does not surface segment-name uniqueness** — creating a duplicate name almost certainly makes
  a second segment rather than erroring. So a workspace-wide by-name scan **doesn't scale**
  (dynamic per-nomination segments can reach 100k+) and create-then-adopt-from-error is **unsafe
  for segments**.
- **Accepted trade-off:** segment provisioning stays **cache-first → create-on-miss** (the existing
  `ensureSegment`). On a cold cache it can create a rare duplicate of a segment that already
  exists in the shared workspace; **humans resolve those in the dashboard.** In the ideal case
  (cache seeded/maintained) there are no duplicates. This is the same model dynamic segments
  already use — Phase 3 does not add scanning or reconciliation to dodge it.

## Decisions (locked)

| Decision | Choice |
|---|---|
| Trigger | **No new workflow.** Append a `bootstrap-resend` step to the **prod** deploy path (`ops-runner/deploy/deploy.sh`, run by `deploy-ops-runner.yml` on push→`main`). Uses the droplet's existing prod env (`RESEND_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) — no new secrets. Gated to prod; staging stays manual (single workspace). |
| Deploy safety | The bootstrap step is **best-effort / non-fatal** — a Resend hiccup logs but never fails the ops-runner deploy (the sync is best-effort by design). |
| Properties / events | **create-if-missing** (keyed/named → Resend returns already-exists; no dup risk). Unchanged. |
| Global segments | **cache-first → create-on-miss** via the existing `ensureSegment` (check `resend_segments` first; if absent, create + insert the row with the new id). **Accept rare cold-cache duplicates**, resolved by humans. No scan, no reconcile, no create-then-error-adopt. |
| New global segment | A **registry constant** in `constants/resend/segments.ts` (`GLOBAL_SEGMENTS`) — **never a migration, never a manual dashboard create**. `resend_segments` is a rebuildable cache the seeder fills. The registry-validation test guards the addition. |
| Go-live | Before the first prod run, the test segments created during testnet debugging are **deleted from the shared workspace** (operational step, owned by us), so prod's first `bootstrap-resend` creates the globals cleanly with no duplicates. No staging→prod row copy needed. |
| Registry validation | A unit test in the **ops-runner Jest suite**, enforced by the existing **`ci-ops-runner.yml`** PR-to-`main` gate (its `constants/**` path filter already covers `constants/resend`). Not a new workflow, not the `/health` endpoint. |
| Automations / templates | **Marketing-owned, created in the dashboard.** The registry **declares** them (documentation); `bootstrap-resend` **logs a reminder** to ensure they exist. The script never creates them. |
| No refactor of prior phases | Confirmed: the create-then-adopt pattern is only used on **unique-keyed** resources (contacts=email, properties=key) where Resend genuinely errors — safe. Segments never used it. |

## Components

### 1. `bootstrap-resend` on the prod deploy (`ops-runner/deploy/deploy.sh`)
- After the existing `pm2 reload`, run `npx tsx src/scripts/bootstrap-resend.ts` from the deployed
  ops-runner dir, using the droplet's env. **Prod only** — guard on whatever the script already
  uses to distinguish prod from the staging app (e.g. `OPS_RUNNER_BASE`/branch); staging's deploy
  must NOT run it (single workspace; testnet provisioned manually).
- **Non-fatal:** capture failure (`… || echo "[deploy] bootstrap-resend failed (non-fatal)"`) so a
  Resend/DB hiccup never blocks the ops-runner deploy or trips the health gate.
- The script itself is unchanged from Phase 2 in behavior (properties + events create-if-missing;
  globals via `ensureSegment`); Phase 3 only (a) invokes it on deploy and (b) adds the
  automations/templates reminder log (component 4).

### 2. New-global-segment workflow (no code change beyond the registry)
- Add the descriptor to `GLOBAL_SEGMENTS` in `constants/resend/segments.ts`. On the next prod
  deploy, `bootstrap-resend` ensures it (cache-miss → create + cache). Document the procedure in
  `deploy.md`.

### 3. Registry-validation test — `ops-runner/src/__tests__/resendRegistry.test.ts`
Imports the registry via `../shared` and asserts:
- property keys unique; every property `type` ∈ {`string`,`number`}.
- global + dynamic segment **keys** unique; global segment **names** unique (deterministic, never
  hand-edited — the only durable re-link handle).
- every event in `EVENT_REGISTRY` references only segments/properties that exist in the catalogs;
  each event's `dynamicSegments` kinds exist in `DYNAMIC_SEGMENTS`.
- Dedupe with the existing Next-side `constants/resend/__tests__/registry.test.ts` — keep **one
  canonical** test (the gated ops-runner one); remove the Next-side duplicate if fully covered.
- Runs under `ci-ops-runner.yml` (already filters `constants/**`) — no workflow change needed;
  note this in `CI.md`.

### 4. Automations/templates declaration + reminder
- Declare the expected base automation + email template for each **live** event (Phase 3: just
  `campaign.voted`) in the registry as data (name + trigger event + purpose) — keeps the registry
  the single source. Future per-event phases extend it.
- `bootstrap-resend` prints a closing reminder listing them: "Ensure these automations/templates
  exist in the Resend dashboard (marketing-owned); the script does not create them."

### 5. Maintainer guide — `docs/runbooks/resend-maintainers.md` (NEW)
A short, plain-language guide for the marketing/outreach maintainers. Content:

> **How dLogos drives Resend (read me first)**
> Contacts, their properties, the segments people land in, and the custom events (e.g.
> `campaign.voted`) are all driven **automatically** by what people do on dLogos. These
> definitions live in our code (a registry) and our backend creates them in Resend for you. The
> backend is the source of truth — Resend mirrors it.
>
> **Your job — automations & email templates**
> - You own the messaging layer. Create and edit **automations** and **email templates** in the
>   dashboard freely.
> - Trigger automations off our existing **events** and target our existing **segments** (e.g.
>   "All Voters"). Use what's already there.
>
> **Never hand-create these — file an engineering ticket instead**
> - Do **not** manually create **contact properties, events, or segments — including global
>   segments.** A manual one isn't in our registry, so the system won't know about it, it can
>   diverge or break the sync, and it can cause duplicates.
> - Need a new property, event, or segment for your automation/template? **File a ticket for
>   engineering.** They add it to the registry; the system provisions it into Resend on the next
>   deploy. Then you wire your automation/template to it.
>
> **Duplicates (rare)**
> - Resend allows two segments to share a name, so a rare duplicate segment can appear from a
>   deploy edge case. If you see two segments with the same name, **don't delete one blindly** —
>   an automation or our sync may point at a specific one. **Flag engineering** to confirm which is
>   the live one; they'll tell you which to keep and you remove the extra.
>
> **In short:** you build the emails and the flows; engineering (via the registry) owns the data
> shapes. When in doubt about properties/events/segments — ticket, don't click.

Link this guide from `docs/archive/resend/architecture.md`.

### 6. Docs
- `CI.md` — note the registry-validation test runs under `ci-ops-runner.yml` (existing gate; no
  new workflow); the `constants/**` filter already covers it.
- `deploy.md` — the prod `deploy.sh` bootstrap step (prod-only, non-fatal); the go-live step of
  deleting testnet debug segments before the first prod run; the new-global-segment procedure.
- `docs/archive/resend/architecture.md` — provisioning now auto-runs on prod deploy; link the
  maintainer guide. `docs/tech-debt.md` — tick "Phase-3 deploy step" done; keep the (now optional)
  full by-name reconcile + dynamic-segment drift reconcile as deferred notes.

## E2E verification item (carry into the testnet E2E)
Empirically test **what Resend does when you create a segment with a name that already exists**
(errors-with-id vs silently duplicates). If it reliably errors **and returns the existing id**, a
future optimization can adopt-from-error to remove even the cold-cache duplicate risk. Until then,
the accepted cache-first + manual-dedup model stands. (Also sanity-check event-create idempotency.)

## Non-goals (Phase 3)
- Paginated by-name segment **reconcile / scan** (doesn't scale on the shared workspace; replaced
  by the accept-dups cache-first model). Deferred as tech-debt if ever needed.
- **Dynamic** per-nomination segment drift reconcile (enumerate all nominations) — deferred.
- **Programmatic** automations/templates creation — marketing owns them in the dashboard.
- Separate Resend workspaces per env — considered and declined (single workspace kept).
- A dedicated Resend CI workflow — the existing `ci-ops-runner.yml` is the gate.

## Tradeoffs & limitations
- **Accepted cold-cache duplicates:** a new global (before its prod cache row exists) could create
  a duplicate of a same-named segment already in the shared workspace; resolved by humans in the
  dashboard. Bounded to the ~15 fixed globals. (The first-prod-run case is avoided by deleting the
  testnet debug segments before go-live.)
- **Best-effort provisioning on deploy:** a Resend outage during deploy leaves definitions
  un-provisioned until the next deploy (or a manual run); it never blocks the deploy.
- **Maintainer discipline is a guardrail, not a hard lock:** Resend's dashboard can't technically
  forbid a manual create; the guide + tickets are the control. Divergence shows up as duplicates
  or un-tracked definitions, which the registry-validation test and dedup runbook catch/clean.

## Testing
- `resendRegistry.test.ts` (ops-runner Jest) — the validation assertions above; `npm test` green.
- `cd ops-runner && npm run typecheck` clean.
- Deploy-step change is shell — verify `deploy.sh` still runs (lint/dry-read); the bootstrap
  invocation is prod-gated and non-fatal. (Do not run `bootstrap-resend` against a live workspace
  from CI — it's exercised in the testnet E2E.)
