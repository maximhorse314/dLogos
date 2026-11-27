# Nomination Seeding UI (Seeding Service Phase 4) — Design Spec

**Date:** 2026-06-17
**Status:** Approved design, pending implementation plan
**Phase:** 4 of 7 (Nomination seeding) in the seeding-service program
**Branch:** `feature/seeding-nomination-ui-phase-4` (off `feature/seeding-orchestrator-phase-3`)
**Depends on:** Phase 3 (`/api/v2/admin/seed` async generate/save/poll + `services/opsRunner` client +
`constants/seedSectionRegistry.ts` + `services/seeding/hydrateVariables.ts`), plus the worker's
Phase-1 prompt service and Phase-2 `/admin/write`.

---

## Background

Phase 3 shipped the server-side seam: one server-only worker client and one auth-gated async
`/api/v2/admin/seed` route (submit→jobId; poll `?jobId=`), with a `section_id` registry and
server-side variable hydration — covering **2** nomination sections (`why_this_matters`,
`topics_questions`).

The Next app already has a mature **`SeedingModal`** (`components/admin/manage/SeedingModal/`): a
lazy-loaded (`next/dynamic`, `ssr:false`), whole-page, multi-section modal that enumerates
`NOMINATION_SECTIONS`, renders per-section review components (`ReviewProps<TRow>`), is gated by
`isDLogosEmail`, opened from `AdminManageTrigger`, and `window.location.reload()`s on save. Its only
"legacy" part is the **data layer**: `useSeedingFlow` calls the old synchronous/partly-nonexistent
endpoints (`/api/v2/admin/ai/generate`, `/api/v2/admin/save`, `/api/v2/admin/ai/prompts`) via the
`SaveOperation`/`buildPayload` + `utils/ai/*` parser path.

**Phase 4 goal:** *full nomination seeding from one place* for **E2E**, shipped to testnet + prod. Do
it by **(a)** expanding the new system's backend coverage to all enabled nomination sections, and
**(b)** rewiring `useSeedingFlow`'s data layer to the Phase-3 async `/api/v2/admin/seed` API — keeping
the modal shell, the `NOMINATION_SECTIONS` registry, and the review components.

### Program position (7 phases)

1. AI Core ✅ 2. Admin Write API ✅ 3. Seeding Orchestrator ✅ (build-green; human PRs into
`feature/bld-2225`). **4. Nomination seeding (this spec).** 5. Prompt management (a dedicated admin
`ai_prompts` CRUD + versioning API; wire the modal's prompt editor). 6. Podcast seeding (same
approach). 7. Section-specific wiring + delete the legacy stack.

---

## Goals (Phase 4)

- **Backend coverage for all 5 enabled nomination sections** through the new system:
  `why_this_matters`, `topics_questions` (done in P3) + `embedded_media`, `updates`, `catalysts`.
- **Rewire `useSeedingFlow`** to drive `/api/v2/admin/seed` (async generate→poll, save→poll) instead
  of the legacy endpoints; remove its `SaveOperation`/`buildPayload`/`utils/ai` usage.
- Keep the modal opening and **generate/save** working with **prompt editing deferred to Phase 5** —
  the prompt-edit controls stay present but **inert** (no network calls); per-section attribution comes
  from the `postAsDlogos` toggle and is resolved **server-side**, so the modal no longer needs an
  `admin_profile_id` fetch.
- Preserve the existing UX: lazy-load, `isDLogosEmail` gate, reload-on-save, the review components.
- **Document the "add a seeding section" recipe in `CLAUDE.md`** (backend + ops-runner + client).
- **Test suites** (unit + an E2E pass over generate→review→save for the 5 sections), and a
  **`npm run build` gate** (Phase-3 lesson: `tsc`+`jest` alone missed a Pages-Router build failure).

## Non-goals (Phase 4)

- **`seed_comments`** — deferred. It is `disabled: true` and requires a *dependent two-step write*
  (resolve/create the "What People Are Saying" topic, then insert `topic_comments` under it; its
  `role` is not a column), which the generic single-table `/admin/write` cannot express. Revisit when
  a dependent-write pattern exists (Phase 7 or a dedicated follow-up).
- **Prompt management/editing** — Phase 5: a dedicated admin `ai_prompts` API (list, get-by-key,
  insert, update, **versioning**; admin-auth) that owns prompt logic, plus wiring the modal's editor.
  In Phase 4 the editor controls are present but inert (no network calls), and the legacy prompt fetch
  is removed so the modal opens cleanly.
- **Podcast-page sections** — Phase 6.
- **Section-specific (per-section) triggers** and **deleting the legacy stack** (`utils/ai/*`,
  `seed-nomination/*`, etc.) — Phase 7.
- **Re-seed idempotency beyond the natural per-section write** — still deferred (insert/append where
  there's no natural key; upsert-on-conflict where there is). See tech debt.

---

## Key decisions (locked during brainstorming)

| Decision | Choice |
|---|---|
| Modal approach | **Rewire the existing modal's data layer**; keep shell + registry + review components. |
| Section scope | **5 enabled sections**; **defer `seed_comments`** (disabled + dependent write). |
| Section pattern | Repeatable per-section backend artifacts (schema + prompt row + admin-ops + policy + formatter). |
| Variables | **Expand `hydrateVariables`** to `{podcast_name, podcast_description, nominee_name, x_handle}`; seeded prompt `{{tokens}}` must match `declaredVars`. |
| Prompt editor | **Deferred to Phase 5.** Controls stay present but inert (no calls); no prompt-mgmt proxy this phase. The legacy prompt fetch is removed. Attribution via the `postAsDlogos` toggle, resolved server-side (no `admin_profile_id` fetch). |
| Save shape | App sends `{section_id, data, context}`; the worker formats per `seedSectionRegistry`. No `SaveOperation`. |
| Idempotency | Natural per-section write: `embedded_media`/`catalysts` upsert on their unique key; `updates` insert/append. |
| PR | **One PR** for the phase (broken into many TDD tasks). |
| Gate | `npm run build` in addition to `tsc --noEmit` + `jest`; worker `typecheck`+`test`. |

---

## Section coverage

All 5 are AI-generated (each has a `promptKey`). Output shape = what generation returns and what the
review component edits; the worker `formatRows` turns the reviewed data into table rows, stamping
attribution + constant columns server-side.

| section_id | promptKey | output schema (`schemas/seeding`) | table | write | onConflict | attribution col | status |
|---|---|---|---|---|---|---|---|
| why_this_matters | nomination.why_this_matters | `{why_this_matters, sources}` | `podcast_nomination_metadata` | upsert | `podcast_id,x_handle` | — | ✅ P3 |
| topics_questions | nomination.topics_questions | `{items:[{type,title,description}]}` | `topics` | insert | — | `creator_id` (+`source:'ai'`) | ✅ P3 |
| embedded_media | nomination.embedded_media | `{items:[{url,description}]}` | `podcast_embedded_media` | upsert | `podcast_id,x_handle,asset_url` | `creator_id` | ➕ new |
| updates | nomination.updates | `{updates:[{title,content}]}` | `nomination_updates` | insert | — | `author_id` | ➕ new |
| catalysts | nomination.catalysts | `{catalysts:[{name,comment,descriptor,social_url,image_url}]}` | `nomination_catalysts` | upsert | `podcast_id,x_handle,name` | `created_by` | ⚠️ extend |

Constant columns set by `formatRows` (server-side, from `ctx`/policy, never the client): e.g.
`embedded_media` → `show_on_nomination:true`, `status:'approved'`, `asset_type`, `order` (index),
`creator_id`; `updates` → `author_id`; `catalysts` → `created_by`, `display_order`. (Exact
`asset_type` value confirmed against `seed-nomination/embedded-media.ts` at implementation.)

> **Output-schema wrappers vs review rows.** Generation returns wrapper objects (`{items}`,
> `{updates}`, `{catalysts}`) or a single object (`why_this_matters`); review components edit flat row
> arrays. The client carries a tiny per-section adapter `resultToRows(result)` / `rowsToData(rows)`
> (e.g. `result.items`, `[result]`) so the review components are unchanged and `data` round-trips back
> through the same seed schema on save. See Unit 5.

---

## Architecture

```
schemas/seeding/                       # +embeddedMedia.ts, +updates.ts, +catalysts.ts (output schemas)
constants/ai_prompt_registry.ts        # +3 entries (promptKey -> {outputSchema, declaredVars})
constants/seedSectionRegistry.ts       # +embedded_media, +updates, +catalysts formatters
schemas/admin-ops/                      # +podcastEmbeddedMedia.ts, +nominationUpdates.ts; EXTEND nominationCatalysts (add `comment`)
services/seeding/hydrateVariables.ts    # expand to {podcast_name, podcast_description, nominee_name, x_handle}
ops-runner/src/services/writes/policy.ts# +podcast_embedded_media, +nomination_updates entries; catalysts schema picks up `comment`
supabase/migrations/<ts>_seed_nomination_prompts.sql  # INSERT ai_prompts rows for the 3 new prompt keys

components/admin/manage/SeedingModal/
  useSeedingFlow.ts                     # REWIRE generate/save to /api/v2/admin/seed (+ poll); drop SaveOperation/utils-ai path; REMOVE prompt fetch (editing → P5); prompt-edit controls inert
  seedClient.ts (NEW)                   # thin client: submitGenerate/submitSave + pollJob over /api/v2/admin/seed
constants/seedSectionRegistry.ts or registry/* # per-section resultToRows / rowsToData adapters
CLAUDE.md                               # "Adding a new seeding section" recipe
```

### Unit 1 — Per-section backend artifacts (the recipe)

For `embedded_media`, `updates`, `catalysts`, add/extend:
1. **`schemas/seeding/<section>.ts`** — Zod output schema (import only `zod`), shared. Ports the shape
   from `utils/ai/parsers/schemas/<section>.ts`.
2. **`constants/ai_prompt_registry.ts`** — `<promptKey>: { outputSchema, declaredVars }`.
3. **`schemas/admin-ops/<table>.ts`** — insert/update schemas for `podcast_embedded_media` and
   `nomination_updates`; **extend `nominationCatalysts`** to add `comment` (nullable) (clears the
   Phase-2 tech-debt). All `.strict()`, zod-only.
4. **`ops-runner/src/services/writes/policy.ts`** — `WRITE_TABLE_POLICY` entries (actions, schemas,
   `matchableColumns`) for the two new tables. (Worker test added per entry.)
5. **`constants/seedSectionRegistry.ts`** — `SeedSection` formatter: `{promptKey, table, action,
   onConflict?, formatRows}`. `formatRows` validates `data` with the seed schema, unwraps it, maps to
   table rows, and stamps attribution (`ctx.attribution_id`) + constant columns.

### Unit 2 — Seed the `ai_prompts` rows (migration)

One migration inserting the 3 active prompt rows (`nomination.embedded_media`, `nomination.updates`,
`nomination.catalysts`), porting the prompt text from `utils/seedNomination/prompts/*` converted to
`{{token}}` templates whose tokens match the prompt's `declaredVars`. Each row carries its
`provider`/`model`/`model_params`/`tools` (embedded_media → Grok + web/x search; updates, catalysts →
Claude + web search). Service-role only; must pass `MIGRATION_BASE=dLogos npm run migrations:check-order`.

### Unit 3 — Expand `hydrateVariables`

`buildSeedVariables` produces `{ podcast_name, podcast_description, nominee_name, x_handle }` (from the
podcast + nominee profile rows), still guarding that every `declaredVars` key has a non-empty value
(per Phase 3). The seeded prompt templates reference exactly these tokens. This closes the
camelCase/snake_case reconciliation tech-debt: the canonical seeding variable names are snake_case.

### Unit 4 — Prompt editing: DEFERRED to Phase 5

No prompt-mgmt API/proxy is built this phase. The modal's prompt-edit controls remain present but
**inert** (no network calls), and `useSeedingFlow` **removes** the legacy prompt fetch so the modal
opens and generates against the seeded active `ai_prompts` rows as-is. Per-section attribution no
longer needs an `admin_profile_id` fetch: the `postAsDlogos` toggle is sent on save and the worker
resolves the id (`resolveAuthorId`). Phase 5 builds the dedicated admin `ai_prompts` API (list,
get-by-key, insert, update, **versioning**; admin-auth) — which will own prompt logic — and wires the
editor.

### Unit 5 — Rewire `useSeedingFlow` + `seedClient`

- **`seedClient.ts`** (browser→Next only): `submitGenerate(section_id, context)` /
  `submitSave(section_id, data, context, postAsDlogos?)` → `{jobId}`; `pollJob(jobId, {intervalMs,
  timeoutMs})` polls `GET /api/v2/admin/seed?jobId=` until `succeeded`/`failed` (returns `result`/throws
  on `failed`). All calls carry the admin access token.
- **`useSeedingFlow` generate:** for each selected section, `submitGenerate` → `pollJob` → adapt
  `result` to review rows (`resultToRows`); preserves the existing parallel-generate + per-section
  status UX.
- **`useSeedingFlow` save (`runAllApply`):** for each section, `rowsToData(rows)` → `submitSave` →
  `pollJob`; collect per-section results for the existing success/failed summary; reload on success.
- **Prompt fetch/edit:** removed this phase — the legacy prompt fetch is dropped and the edit controls
  are inert (Unit 4). The modal generates against the seeded active prompts; no `admin_profile_id`.
- Per-section **`resultToRows`/`rowsToData`** adapters live alongside the section definitions (or a
  small parallel map keyed by `section_id`) so review components stay unchanged.
- Untouched: `next/dynamic` lazy-load, `isDLogosEmail` gate, `AdminManageTrigger`, the
  `window.location.reload()` on save, and the review components.

### Unit 6 — `CLAUDE.md` recipe

A new subsection "Adding a new seeding section" listing the Unit-1 steps (+ prompt-row migration,
hydration vars, and the client `resultToRows`/`rowsToData` + that the section appears in
`NOMINATION_SECTIONS`/`PODCAST_SECTIONS`). Cross-references the specs.

---

## Data flow (per section)

```
generate:
  modal ─submitGenerate(section_id, context)─▶ /api/v2/admin/seed {action:'generate'} ─▶ {jobId}
  modal ─pollJob(jobId)─▶ GET ?jobId= ─▶ {status, result}        (worker: generate→validate)
  resultToRows(result) ─▶ review component (admin edits)
save:
  modal ─submitSave(section_id, rowsToData(rows), context, postAsDlogos?)─▶ {action:'save'} ─▶ {jobId}
  modal ─pollJob(jobId)─▶ GET ?jobId= ─▶ {status, result:{results}}   (worker: formatRows→/admin/write)
  all sections succeeded ─▶ window.location.reload()
```

## Error handling

| Condition | Behavior |
|---|---|
| Not a dLogos admin (client) | Trigger not shown (`isDLogosEmail`); server routes 401/403 via `requireAdmin`. |
| Generation job `failed` | `pollJob` surfaces the worker error; that section shows a failed state; others proceed. |
| Reviewed `data` fails the seed schema on save | Worker 400 (nothing written); the section's save shows the issue. |
| Save job partially fails | Per-section results drive the existing success/failed summary; reload only on success. |
| Poll exceeds timeout | `pollJob` rejects with a timeout; the section shows failed; admin can retry (re-submit). |

## Testing strategy (TDD)

- **Shared schemas:** each new `schemas/seeding/*` and `schemas/admin-ops/*` parses valid/invalid;
  catalysts `comment` accepted.
- **seedSectionRegistry formatters:** each new `formatRows` produces correct rows incl. unwrap,
  attribution stamping, constant columns, onConflict; invalid `data` throws.
- **hydrateVariables:** returns the 4 vars; missing podcast/nominee/empty values throw; declaredVars
  guard.
- **Worker policy:** the two new tables accept allowed actions and reject others (worker Jest).
- **Modal opens without prompt editing:** the rewired flow makes no prompt-fetch call and the
  prompt-edit controls are inert (no network); the modal still opens and generate/save work.
- **`seedClient` + `useSeedingFlow`:** mock fetch — submit→poll happy path, `failed` job, timeout;
  `resultToRows`/`rowsToData` round-trip per section; save summary; reload-on-success.
- **E2E pass:** with the seeded prompts + a worker reachable (or mocked at the Next boundary), exercise
  generate→review→save for the 5 sections end-to-end.
- **Migration:** `MIGRATION_BASE=dLogos npm run migrations:check-order` passes.
- **Build gate:** `npm run build` succeeds (no Pages-Router-only breakages), plus `tsc --noEmit`,
  app `jest`, and worker `typecheck`+`test`.

## Files

- **Shared (new):** `schemas/seeding/{embeddedMedia,updates,catalysts}.ts`;
  `schemas/admin-ops/{podcastEmbeddedMedia,nominationUpdates}.ts`. **Modified:**
  `schemas/admin-ops/nominationCatalysts.ts` (+`comment`), `constants/ai_prompt_registry.ts`,
  `constants/seedSectionRegistry.ts`, `services/seeding/hydrateVariables.ts`.
- **Worker (modified):** `ops-runner/src/services/writes/policy.ts` (+2 tables) + tests; `src/shared.ts`
  re-exports if needed.
- **Migration (new):** `supabase/migrations/<ts>_seed_nomination_prompts.sql`.
- **App (new):** `components/admin/manage/SeedingModal/seedClient.ts`; per-section
  `resultToRows`/`rowsToData` adapters. **Modified:**
  `components/admin/manage/SeedingModal/useSeedingFlow.ts` (rewire generate/save; remove prompt fetch;
  inert edit controls).
- **Docs:** `CLAUDE.md` recipe; `docs/tech-debt.md` updates (catalysts `comment` resolved; seed_comments
  dependent-write deferred; any new debt).
- **Unchanged:** the worker generate/write jobs, the Phase-3 seed route's core, `AdminManageTrigger`,
  the review components, `next/dynamic` wiring.

## PR

Single PR, branch `feature/seeding-nomination-ui-phase-4`, into `feature/seeding-orchestrator-phase-3`
(stacked; the human merges Phase 3 into `feature/bld-2225` first, then this). The human pushes/opens PRs.

## Open questions / deferred (tracked in `docs/tech-debt.md`)

- **`seed_comments`** dependent-write/topic-resolution pattern (deferred; section stays disabled).
- **`embedded_media` `asset_type`** value(s) for AI-suggested URLs — confirm against
  `seed-nomination/embedded-media.ts` when writing `formatRows`.
- **`why_this_matters.sources`** still dropped (no column) — unchanged from Phase 3.
- **Prompt management** (a dedicated admin `ai_prompts` API: list, get-by-key, insert, update,
  versioning, admin-auth; + wiring the modal editor) — **Phase 5**. That API will own prompt logic, so
  the worker's `updatePrompt`/`createPromptVersion` become superseded (retire in Phase 7).
- **Legacy retirement** (`utils/ai/*`, `seed-nomination/*`, `SaveOperation`) — Phase 7.
