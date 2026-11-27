# Phase 5 — Prompt Management: Design

**Status:** Approved (brainstorm complete)
**Date:** 2026-06-18
**Branch:** `feature/prompt-management-phase-5` (off `dLogos/develop`)
**Program:** ops-runner seeding service, phase 5 of 7. See
`docs/superpowers/seeding-service-phase3-handoff.md` and memories
`seeding-service-program-status`, `phase5-kickoff`.

---

## 1. Goal

Build a dedicated **admin `ai_prompts` API in the Next app** that owns prompt
**management** — list, get-by-key, and update — and **wire the SeedingModal's
prompt editor to it so editing is live**. This supersedes the ops-runner's prompt
**write** paths and resolves the Phase-4 carried tech debt (the inert prompt editor
+ `forceRegenerate`).

**Kept deliberately simple to begin with** (incorporate more as we go):
- **No versioning.** Updating a prompt edits the single active row in place; we do
  not create new versions. The version-management RPC is dropped (§7).
- **No insert via the API.** New prompt keys arrive through migrations (they also
  need a `promptRegistry` entry + Zod output schema), so the API is read + update
  only.
- **No per-run overrides**, no generation dedup-bypass, no `sectionInputs` wiring
  (the latter is relevant only to Phase-6 podcast `episode_breakdown`; no current
  nomination section uses a `SetupComponent`).

## 2. Ownership & architecture

- **Prompt management lives entirely in the Next app**, not the ops-runner. A new
  admin API (`pages/api/v2/admin/ai-prompts/*`), gated by `requireAdmin`, talks to
  Supabase with the **service-role client** (`ai_prompts` is service-role only).
- **dLogos email is already enforced** by `requireAdmin` (`isDLogosEmail` → 403
  otherwise). Using that gate satisfies the admin-only requirement; no extra check.
- **The ops-runner keeps only its generation-time READ** of the active prompt row
  (`fetchActivePromptRow` → `getActivePrompt` → `assemblePrompt`). Its prompt
  **write** paths are deleted (§6). The worker never writes prompts again.
- **Output contract is already derived from the Zod schema at generation time** —
  `services/structured/index.ts` (`generateStructured`) computes
  `zodToJsonSchema(promptRegistry[key].outputSchema)` and appends it to the user
  prompt. No change needed there; the editor's read-only output display derives
  from the **same** schema, so the admin sees exactly what the LLM receives.

```
Admin browser (SeedingModal editor)
   │  GET / PUT   (Bearer admin token)
   ▼
pages/api/v2/admin/ai-prompts/*   ──requireAdmin (dLogos email)──▶ service-role Supabase
   │                                                                  └─ .update() active row (in place)
   │ services/aiPrompts/promptAdminService.ts (testable; takes a SupabaseClient)
   ▼
constants/ai_prompt_registry.ts (outputSchema, declaredVars)
   └─ zod-to-json-schema ─▶ output_schema (display)   declaredVars ─▶ variable chips + validation

ops-runner (generation only): /ai/generate → generateStructured
   → assemblePrompt → fetchActivePromptRow (READ active row)
   → append zodToJsonSchema(outputSchema) to the prompt
```

## 3. Update semantics (no versioning)

`PUT /ai-prompts/[key]` updates the **active row in place**:

- `.update()` the row matched by `key` + `is_active = true` with the provided
  editable fields and a fresh `updated_at`.
- 404 if there is no active row for `key`.
- Provider is stored as the `ProviderName` code name (`'claude' | 'grok' |
  'openai'`).

No version increment, no `is_active` flipping, no RPC. Every key keeps its single
seeded row (version `1`, active). The `version` / `is_active` columns and the
one-active-per-key index stay in the schema (unused churn now; available if
versioning returns later).

## 4. The Next admin API

A thin service `services/aiPrompts/promptAdminService.ts` holds the logic and
takes a `SupabaseClient` argument (unit-testable with a mock, mirroring the worker
service style). Routes stay thin. Standard `{ success, error, data }` envelope.

**Provider normalization (shared constant).** `ProviderName` (`'claude' | 'grok' |
'openai'`) and the alias map live in `constants/providers.ts` — one source of truth
imported by **both** the app and the worker (via `ops-runner/src/shared.ts`),
replacing the worker's duplicate `PROVIDER_ALIASES`. The worker's canonical name
unifies from `gpt` onto `openai`. `normalizeProviderName(raw): ProviderName | null`
is the shared lookup guard; the API augmentation falls back to `'claude'` on null,
while the worker's `resolveProviderName` throws on null (generation must fail loud).
Saves write the canonical code name. `components/admin/manage/types.ts` re-exports
`ProviderName` from the constant so existing imports keep working.

**Registry-derived, read-only metadata.** Get-by-key and list augment each row
with derived fields, computed server-side from `constants/ai_prompt_registry.ts`
(keeps `zod-to-json-schema` in Node, out of the browser bundle).

**One shared row type — `AdminPromptRow`.** Define the wire shape once in
`services/aiPrompts/types.ts` and reuse it across the route, `promptAdminService`,
`promptClient`, and the modal — replacing the bespoke `StoredPrompt` shape. This is
the single source of truth for the augmented row:

```ts
// services/aiPrompts/types.ts
export type AdminPromptRow = {
  id: string;
  key: string;
  version: number;
  is_active: boolean;
  system_prompt: string | null;
  user_prompt: string | null;
  provider: ProviderName;          // normalized from the DB free-text column
  model: string | null;
  tools: unknown;                  // jsonb passthrough
  model_params: Record<string, unknown>;
  description: string | null;
  // derived, read-only (null for keys not in promptRegistry, e.g. Phase-6 podcast):
  output_schema: Record<string, unknown> | null;   // JSON Schema from outputSchema
  declared_vars: string[] | null;                  // promptRegistry[key].declaredVars
};
```

(No `output_structure` — the column is dropped, §7.) The `$schema` envelope noise
from `zod-to-json-schema` is stripped from `output_schema` for readability.

### Routes

- `pages/api/v2/admin/ai-prompts/index.ts`
  - **GET** → list all **active** prompts (every key), each augmented per above.
    `data: AdminPromptRow[]`.
- `pages/api/v2/admin/ai-prompts/[key].ts`
  - **GET** → active prompt for `key` (404 if none). `data: AdminPromptRow`.
  - **PUT** → update per §3. Zod-validated body (editable fields optional; the
    modal sends `system_prompt` / `user_prompt` / `provider`). `data:
    AdminPromptRow`.

The API operates on **any** key present in `ai_prompts` (not restricted to
`promptRegistry`) so Phase-6 podcast keys work without code changes. Method
gating, auth, and rate limiting come from `requireAdmin`.

## 5. SeedingModal wiring

Data access goes through **TanStack Query** (the CLAUDE.md data-fetching standard),
not raw fetch + `useState`. Raw fetch fns live in
`components/admin/manage/SeedingModal/promptClient.ts` (`fetchActivePrompts` (list),
`savePromptEdits`); TanStack hooks in `hooks/queries/useAdminPrompts.ts` wrap them:
- `useAdminPromptsQuery()` → active prompts indexed by key (server state in the
  query cache; key factory `adminPromptKeys` in `lib/queryKeys.ts`).
- `useSavePromptMutation()` → `PUT`; `onSuccess` reconciles the list cache with the
  returned row, `onSettled` invalidates. (Full optimistic-with-rollback is deferred —
  the editor's local draft already gives instant feedback.)

Changes in `useSeedingFlow.ts` + `steps/ConfigureStep.tsx` + `SeedingModal.tsx`:

- **Query-backed prompts.** Replace the `AI_PROMPT_DEFAULTS_BY_KEY` seeding of
  `storedPrompts` with `useAdminPromptsQuery().byKey`. An effect seeds the open
  section's editor draft (`draftUser`/`draftSystem`/`draftProvider`) from the cached
  row once loaded; the read-only panel uses the derived `output_schema` /
  `declared_vars`. (`ensureEditState` is removed — the effect handles seeding.)
- **Real save.** `handleSavePromptEdits` validates declared vars then calls the save
  mutation; the mutation's cache reconcile updates `storedPrompts`, the handler
  stamps `savedAt` + toasts. Replaces the no-network toast stub.
- **Missing-variable validation (block save).** The authoritative variable list is
  `declared_vars` (from the registry, server-returned). On Save, if any declared
  variable token (`{{var}}`) is absent from the edited **system + user** prompt
  text combined, **block the save** and show a sonner **error** toast naming the
  missing variable(s). (Rationale: a dropped variable silently degrades the
  generated prompt; the registry is the source of truth for what must appear.)
- **Variable chips.** The "Insert:" chips render `declared_vars` (authoritative)
  rather than tokens extracted from the current draft, so the admin can re-insert a
  variable they removed.
- **Output structure display.** The read-only panel renders `output_schema`
  (pretty-printed JSON) instead of `stored.output_structure`.
- **Shared row type.** Replace the bespoke `StoredPrompt` shape (in
  `useSeedingFlow.ts`) with the shared `AdminPromptRow` from
  `services/aiPrompts/types.ts` — one wire shape across API, service, client, and
  modal (no `output_structure`; gains `output_schema` / `declared_vars`).
- **Removals.**
  - Delete the "Override for this run only" toggle, `EditState.override`, the
    setter-less `overrides` state, the `PromptOverride` usage in the modal, and the
    `override` status pill. The save button is always "Save".
  - Delete `forceRegenerate` (toggle + state) from `useSeedingFlow.ts` and
    `SeedingModal.tsx`. (Legacy `SeedNominationModal.tsx` /
    `WhyThisMattersGeneratorSection.tsx` are untouched — Phase-7 cleanup.)
- **Untouched.** `sectionInputs` (dormant; no nomination `SetupComponent`). The
  unused `providerOverride` param in `seedClient`/seed route/worker stays as-is —
  removing it would needlessly touch the worker `/ai/generate` contract.

## 6. ops-runner write-path removal

Delete (no external callers — verified; only the worker's own tests referenced
them, and the unrelated Airtable `seed-page/prompts.ts` is a different system):

- `services/prompts/db.ts`: `updateActivePromptRow`, `insertNextPromptVersion`.
- `services/prompts/index.ts`: `updatePrompt`, `createPromptVersion`.
- `services/prompts/editable.ts` (whole file — only used by the removed writers).
- `http/routes/prompts.ts` (the `PATCH /ai/prompts/:key` route) and its mount in
  `http/server.ts`.
- Dead tests: `src/__tests__/prompts.route.test.ts`; the `updatePrompt` /
  `createPromptVersion` cases in `src/__tests__/prompts.test.ts`.

**Keep:** `fetchActivePromptRow`, `getActivePrompt`, `assemblePrompt`,
`interpolate`, `types.ts` (the read path); `generateStructured` (unchanged).

Update `ops-runner/README.md`: drop the `PATCH /ai/prompts/:key` endpoint row and
the "`updatePrompt` edits the active row / `createPromptVersion` branches a new
version" note; state that prompt management is now the Next admin API (read +
in-place update; no versioning).

## 7. Migration — simplify `ai_prompts`

One migration `supabase/migrations/20260618000000_simplify_ai_prompts.sql` does two
related cleanups:

```sql
BEGIN;
-- No versioning: prompts are updated in place by the Next admin API.
DROP FUNCTION IF EXISTS public.create_ai_prompt_version(text, jsonb);
-- Output contract is derived from the Zod schema at generation time; the column
-- is vestigial (zero readers; never populated).
ALTER TABLE public.ai_prompts DROP COLUMN IF EXISTS output_structure;
COMMIT;
```

After develop head `20260617000000`; service-role table. Must pass
`MIGRATION_BASE=dLogos npm run migrations:check-order`.

**Why dropping `output_structure` is safe:** zero readers anywhere — the worker's
`AiPromptRow` type omits it, `assemblePrompt` never returns it, the (now-dropped)
RPC never wrote it, and the seed migrations never populated it (always `NULL`).
Output is governed solely by the Zod schema in `promptRegistry`.

**No prompt-token fix needed.** Verified the seeded `user_prompt` templates contain
only declared + hydrated tokens (`podcast_name`, `nominee_name`,
`podcast_description`, `x_handle`). The lone `{{token}}` in
`20260617000000_seed_nomination_prompts.sql` is on line 4 inside a `--` SQL comment,
not in any prompt string, so `interpolate()` never sees it. No corrective migration.

## 8. Delete `services/aiPrompts/defaults.ts`

Once the editor fetches live and output is schema-derived, `AI_PROMPT_DEFAULTS_BY_KEY`
has **no remaining consumer** (`useSeedingFlow` is its only importer today) and is
non-authoritative (the DB seed migrations are hand-written, not generated from it).
Delete the file — dead code and a stale duplicate of the DB prompt text that would
drift. The DB is the single source of truth.

## 9. Dependencies

Add `zod-to-json-schema@^3.25.2` to the **app** `package.json` (already proven in
`ops-runner`; zod v3 compatible). Used only by the API route (Node), not the
browser bundle.

## 10. Testing (TDD)

- **Next (`npx jest`):**
  - `promptAdminService` unit tests with a mocked `SupabaseClient`: list (active
    only); get-by-key (incl. 404); update writes the active row in place with the
    given fields + `updated_at`; provider normalization; augmentation with
    `output_schema` / `declared_vars` (and `null` for unregistered keys).
  - Route tests for `GET` list / `GET [key]` (incl. 404) / `PUT` (admin gate, body
    validation, augmented response shape).
  - Modal: `handleSavePromptEdits` calls the API and updates `storedPrompts`;
    missing-variable Save is blocked with an error toast and no network call;
    override + `forceRegenerate` controls are gone.
  - Baseline must stay **4 failed suites / 4 tests** (pre-existing, unrelated:
    `NominationSignForm.vote`, `useNominationSignatures`, `useTopicEngagement`,
    `speakers/getServerSideProps`). No new failures.
- **ops-runner (`npm run typecheck` + `npm test`):** removed-path tests deleted;
  remaining prompt tests green; typecheck green.
- **Gate every commit on:** `npm run build` + `npx tsc --noEmit` + `npx jest`;
  worker-touching commits also on `cd ops-runner && npm run typecheck && npm test`.

## 11. Tech debt

Mark the "Inert prompt-editor + regenerate controls in SeedingModal" item
**resolved** in `docs/tech-debt.md`, recording what stays deferred by design:
versioning (in-place update only for now), API insert, per-run prompt-text
override, and `sectionInputs` wiring (Phase-6 podcast `episode_breakdown`).

## 12. Documentation & deployment (end of phase)

Update **as we go** and verify at the finish-branch step:

- **`ops-runner/README.md`** — drop the `PATCH /ai/prompts/:key` endpoint row
  (line ~163) and the "`updatePrompt` edits the active row / `createPromptVersion`
  branches a new version" note (line ~187); state prompt management is the Next
  admin API (read + in-place update, no versioning).
- **`CLAUDE.md`** — the "Adding a new seeding section" recipe step 3 mentions
  inserting an `ai_prompts` row: confirm it no longer implies an
  `output_structure` value or versioning. Update the ops-runner section / Phase-7
  cleanup list to reflect that the worker prompt-write endpoints are now removed
  (Phase 5), not pending. Add a one-line pointer to the new admin `ai-prompts` API.
- **`docs/tech-debt.md`** — mark the inert-editor item resolved (§11); update the
  Phase-7 cleanup entry that listed "superseded worker prompt-write endpoints"
  (now done).
- **Railway guide / `ops-runner/railway.json`** — **expected: no change.** The
  worker imports no NEW repo-root path (still `constants/ai_prompt_registry` +
  `schemas/seeding`, already in `watchPatterns`); it only loses a route. Verify
  `watchPatterns` and the README Railway section need no edit.
- **Env / `.env.local.example`** — **expected: no new vars.** The admin API uses
  the existing service-role client + admin auth; `zod-to-json-schema` is a build
  dep, not an env var. Verify nothing new is required.

## 13. Conventions (program-wide, unchanged)

Shared contract files (`schemas/seeding`, `schemas/admin-ops`,
`constants/ai_prompt_registry`) import only zod v3; the worker reaches them via
`ops-runner/src/shared.ts`, never `@/`. Never `import "server-only"` (breaks
Pages-Router `next build`). New worker tables service-role only. Remote is
`dLogos`; the human pushes branches / opens PRs. Single PR for the phase.

## 14. Files touched (summary)

**New:**
- `constants/providers.ts` (shared provider-name constant)
- `pages/api/v2/admin/ai-prompts/index.ts`, `pages/api/v2/admin/ai-prompts/[key].ts`
- `services/aiPrompts/promptAdminService.ts`, `services/aiPrompts/types.ts`
- `components/admin/manage/SeedingModal/promptClient.ts`,
  `components/admin/manage/SeedingModal/promptVars.ts`
- `hooks/queries/useAdminPrompts.ts`
- `supabase/migrations/20260618000000_simplify_ai_prompts.sql`
- Tests for the above.

**Modified:**
- `components/admin/manage/SeedingModal/useSeedingFlow.ts`,
  `steps/ConfigureStep.tsx`, `SeedingModal.tsx`
- `components/admin/manage/types.ts` (re-export `ProviderName`), `lib/queryKeys.ts`
- `package.json` (+ `zod-to-json-schema`)
- `ops-runner/src/services/prompts/db.ts`, `index.ts`, `ops-runner/src/http/server.ts`
- `ops-runner/src/services/llm/types.ts`, `providerRegistry.ts`, `providers/openai.ts`,
  `ops-runner/src/shared.ts`, `ops-runner/tsconfig.json`, `ops-runner/src/__tests__/llm.test.ts`
- `ops-runner/README.md`, `CLAUDE.md`, `docs/tech-debt.md`

**Deleted:**
- `services/aiPrompts/defaults.ts`
- `ops-runner/src/services/prompts/editable.ts`, `ops-runner/src/http/routes/prompts.ts`
- `ops-runner/src/__tests__/prompts.route.test.ts`; write-path cases in `prompts.test.ts`
