# Seeding Service — Phase 4 Handoff

**Purpose:** Everything needed to start Phase 4 (Nomination Seeding UI) in a fresh session.
**As of:** Phase 4 spec approved & committed; implementation plan NOT yet written.

---

## Where we are

The `ops-runner` **seeding service** is a **7-phase** program (each phase = its own
spec → plan → implementation → single PR):

1. **AI Core** — ✅ merged.
2. **Admin Write API** — ✅ merged into `feature/bld-2225`.
3. **Seeding Orchestrator** — ✅ COMPLETE, build-green; its PR (#1840) is merged. Next-app seam:
   `services/opsRunner` client + auth-gated async `pages/api/v2/admin/seed.ts` (submit→`jobId`; poll
   `?jobId=`) + `constants/seedSectionRegistry.ts` + `services/seeding/hydrateVariables.ts`, plus a
   generic `GET /jobs/:id` in the worker. Covers 2 sections (`why_this_matters`, `topics_questions`).
4. **Nomination seeding** — ⬜ THIS PHASE (spec approved, plan pending).
5. **Prompt management** — later: dedicated admin `ai_prompts` API (list, get-by-key, insert, update,
   versioning; admin-auth) that owns prompt logic; wire the modal's prompt editor.
6. **Podcast seeding** — later: same approach for the podcast page.
7. **Section-specific wiring + delete the legacy stack** — later.

## Branch / git state (IMPORTANT — verify first)

- **Work on `feature/seeding-nomination-ui-phase-4`.** It currently sits at the same commit as the
  merged Phase-3 branch + the Phase-4 spec (fast-forwarded). Confirm with `git branch --show-current`
  and `git status` (should be clean) before starting.
- Phase 3's PR (#1840) is already merged. Phase 4 stacks on top. The **human pushes branches / opens
  PRs** (no git credentials in the agent environment). Remote is **`dLogos`** (not `origin`).
- Migration order check (if a migration is added): `MIGRATION_BASE=dLogos npm run migrations:check-order`.

## The spec (READ THIS FIRST)

`docs/superpowers/specs/2026-06-17-nomination-seeding-ui-phase4-design.md` — approved design. It has
the section-coverage table, the per-section backend recipe, the client rewire, error handling,
testing, and files. Don't re-litigate the locked decisions below.

## Phase 4 scope (from the spec)

**Goal:** *full nomination seeding from one place* for E2E, shipped to testnet + prod, by (a) expanding
the new system's backend coverage to all **5 enabled** nomination sections and (b) rewiring the
existing modal's data layer to the async `/api/v2/admin/seed` API. One PR.

**Two halves:**
- **Backend coverage** for `embedded_media`, `updates`, `catalysts` (the 2 P3 sections are done) via
  the repeatable per-section recipe: `schemas/seeding/<s>.ts` output schema → `ai_prompt_registry`
  entry → `ai_prompts` seed-migration row (port prompt text from `utils/seedNomination/prompts/*` to
  `{{token}}` templates; per-prompt provider/tools) → `schemas/admin-ops/<table>.ts` + worker
  `policy.ts` entry (and **extend `nominationCatalysts`** to add `comment`) → `seedSectionRegistry`
  formatter. Plus **expand `hydrateVariables`** to `{podcast_name, podcast_description, nominee_name,
  x_handle}`.
- **Client rewire** of `components/admin/manage/SeedingModal/useSeedingFlow.ts`: a small `seedClient`
  (submit→poll) drives generate + save through `/api/v2/admin/seed`; per-section
  `resultToRows`/`rowsToData` adapters keep the review components unchanged; drop the
  `SaveOperation`/`utils/ai` path. Keep `next/dynamic` lazy-load, `isDLogosEmail` gate, reload-on-save.

**Locked decisions (do NOT re-litigate):**
- Rewire the existing modal's data layer (keep shell + `NOMINATION_SECTIONS` registry + review components).
- **5 enabled sections**; **defer `seed_comments`** (disabled; needs a dependent topic write the generic
  `/admin/write` can't express).
- **Prompt editing is DEFERRED to Phase 5** — the modal's prompt-edit controls stay present but
  **inert** (no network calls); **remove the legacy prompt fetch** so the modal opens; attribution via
  the `postAsDlogos` toggle, resolved server-side (no `admin_profile_id` fetch, no prompt proxy).
- Natural per-section write (idempotency deferred): `embedded_media`/`catalysts` upsert on their unique
  key; `updates` insert/append.
- **Document an "add a seeding section" recipe in `CLAUDE.md`** as a deliverable.

## How we work (process — follow exactly)

- Superpowers skills, in order: **writing-plans** (TDD, bite-sized, full code) →
  **subagent-driven-development** (fresh implementer per task; two-stage review = spec compliance then
  code quality; fix Critical/Important before moving on; broad whole-branch review at the end) →
  **finishing-a-development-branch**. (Brainstorming is already done — the spec is approved.)
- **Gate every commit on `npm run build`** in addition to `npx tsc --noEmit` + `npx jest`. (Phase-3
  lesson: `tsc`+`jest` passed but `next build` failed on `import "server-only"`, which is **banned** in
  this Pages-Router app.) Worker changes also gate on `cd ops-runner && npm run typecheck && npm test`.
- **Build out test suites** (unit + an E2E pass over generate→review→save for the 5 sections) — a
  required deliverable, not an afterthought.
- Record tech debt continually in `docs/tech-debt.md`.

## Locked conventions (whole program)

- **Shared contract files** (`schemas/seeding/*`, `schemas/admin-ops/*`,
  `constants/ai_prompt_registry.ts`) import **only `zod` (v3)**; the worker reaches them via
  `ops-runner/src/shared.ts` (relative bridge), **never `@/`**; the Next app uses `@/`.
- **Attribution is resolved server-side** (`resolveAuthorId`) and stamped onto rows; the worker does no
  identity lookup; the browser never supplies identity.
- **`services/opsRunner` is server-only** (no browser→worker calls; no `NEXT_PUBLIC_`; **no
  `import "server-only"`**).
- **Queued + poll** everywhere; durable record in `background_jobs`.
- New worker tables/migrations: service-role only; pass the migration-order check.

## Pointers

- Spec: `docs/superpowers/specs/2026-06-17-nomination-seeding-ui-phase4-design.md`
- Prior specs/plans: `docs/superpowers/specs|plans/2026-06-{16,17}-*`
- Phase-3 handoff (program background): `docs/superpowers/seeding-service-phase3-handoff.md`
- Worker docs: `ops-runner/README.md`; conventions in `CLAUDE.md` (ops-runner sections)
- Tech debt: `docs/tech-debt.md` (Phase-4 items: catalysts `comment`, seed_comments dependent write,
  variable-key reconciliation, `why_this_matters.sources`)
- Memory: `seeding-service-program-status`, `phase4-seeding-ui-plan`, `phase4-ops-runner-wiring`

## Suggested kickoff prompt for the new session

> Continue the dLogos seeding service with **Phase 4 (Nomination Seeding UI)**. Read
> `docs/superpowers/seeding-service-phase4-handoff.md` first, then the approved spec
> `docs/superpowers/specs/2026-06-17-nomination-seeding-ui-phase4-design.md`. First verify you're on
> branch `feature/seeding-nomination-ui-phase-4` with a clean tree. The brainstorm/spec are done — go
> straight to **writing-plans** to create the implementation plan, then execute **subagent-driven**
> (two-stage review, one PR at the end), exactly as Phase 3. Gate every commit on `npm run build` +
> `tsc` + `jest` (and worker `typecheck`+`test` for worker changes). Build out the test suites as a
> deliverable. The human pushes branches / opens PRs.
