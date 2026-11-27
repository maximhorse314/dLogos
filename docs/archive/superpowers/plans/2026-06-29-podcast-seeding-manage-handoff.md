# Handoff — Podcast-page Seeding & Admin-Management (Seed + Manage modals)

**Status:** Planned. **Author context:** written 2026-06-29 at the end of the
nomination seeding/manage hardening arc (PR #1911 on `integration/admin-modal-cd`).
**Goal of this doc:** give a fresh session everything needed to bring the **podcast
page** to full parity with the nomination page — both the **Seed modal** (Configure →
Generate → Review → Save) and the **Manage modal** — reusing the existing
architecture. New code should be mostly *wiring + a few registries + a few review
components over existing primitives*, plus **one real refactor** (surface-aware
hydration).

Read alongside: `docs/features/seeding/architecture.md`, `docs/features/admin-ops/architecture.md`,
`docs/tech-debt.md`, and `CLAUDE.md` (the seeding sections + the "Adding a new
seeding section" recipe).

---

## 0. Prerequisite: merge PR #1911 first

PR #1911 (`integration/admin-modal-cd` → `develop`) carries the new data layer,
primitives, guardrails, and fixes this work builds on (the unified `SectionCardReview`
failure pill, `PasteFromLLMPopover`, `useSectionSaves`, RowListEditor new-card/scroll,
debug mode, etc.). **Merge it to `develop`, then branch podcast work off `develop`**
(not stacked) so you have the foundation.

---

## 1. What already exists (reuse, don't rebuild)

**Surface-agnostic by design.** `Surface = 'podcast' | 'nomination'`
(`components/admin/manage/types.ts`). The Seed flow already selects sections by surface:
`useSeedingFlow` picks `PODCAST_SECTIONS` vs `NOMINATION_SECTIONS`
(`components/admin/seeding/useSeedingFlow.ts`). The Manage modal is built around the
same registry + primitives.

**Shared primitives (the core — use as-is):**
- `components/admin/ui/primitives/SectionCard.tsx` — accordion card shell.
- `components/admin/ui/primitives/SectionCard.Review.tsx` — header (title + `status`
  slot + **`failure` copy-error button** + `errors` zod info-icon) + `addActions`/
  `footerRight` footer. **One failure surface for both modals** (just landed).
- `components/admin/ui/primitives/SectionCard.PromptEditor.tsx` — Configure-step prompt
  editor card (checkbox + pencil).
- `components/admin/ui/primitives/SectionBody.tsx` — body states: `loading` / `error` /
  `ready` (empty state is owned by the review component, e.g. RowListEditor).
- `components/admin/ui/primitives/FullScreenModal.tsx` — modal chrome + step progress.
- `components/admin/ui/shared/RowListEditor.tsx` — row editor: dashed **"New (unsaved)"**
  card (renders BELOW existing rows; new rows append + scroll-to-newest), soft-delete +
  Restore. Owns the add/paste UX for ALL row-list sections.
- `components/admin/ui/shared/makeRowReview.tsx` — factory for thin per-section review
  components (`newRow` + `renderRow`).
- `components/admin/sections/PasteFromLLMPopover.tsx` + `promptPaste.ts` — per-section
  Copy-prompt / Paste-from-LLM (client-hydrated; appends the registry output schema).

**Shared data layer:**
- `hooks/queries/useSeedRunner.ts` (over `useBatchJobs.ts`) — per-section generate
  (submit→poll), incremental per-section status.
- `hooks/queries/useSectionSaves.ts` — batched per-section save + one shared status poll.
- `lib/queryKeys.ts` (`seedingKeys`).
- `components/admin/sections/sectionAdapters.ts` — `resultToRows` / `rowsToData` per
  section_id (generation wrapper ↔ review rows).

**Registries / contracts:**
- `components/admin/sections/registry/{nomination,podcast}/` — `ManageSection` list per
  surface (`NOMINATION_SECTIONS` / `PODCAST_SECTIONS`).
- `constants/seedSectionRegistry.ts` — `SeedSection` (`promptKey`, `table`, `action`,
  `formatRows`/`buildWriteOps`, server-stamped attribution/constants).
- `constants/ai_prompt_registry.ts` — `PromptKey → { outputSchema (zod), declaredVars }`.
- `schemas/seeding/*` (generation output) + `schemas/admin-ops/*` (`.strict()` write
  schemas). Zod-only; worker reaches them via `ops-runner/src/shared.ts`.
- Worker: `ops-runner/src/services/writes/policy.ts` (`WRITE_TABLE_POLICY`),
  `services/structured/` (generate + `debugFixtures.ts` + `creditErrors.ts`),
  `queue/jobs/{aiGenerate,adminWrite}.ts`.

**Server API + guardrails:**
- `pages/api/v2/admin/seed.ts` (generate + legacy save) and
  `pages/api/v2/admin/manage.ts` (canonical save) — both call ops-runner via
  `services/opsRunner/`.
- `services/appConfig/getSeedingGuardrails` — env-gated (by `app_configs.environment`):
  prod = real+enabled; non-prod = seeding **DEBUG by default** + admin-management on,
  overridable via `ops_runner_seeding_debug` / `admin_management_disabled`.

**Current podcast state (the gap):** `PODCAST_SECTIONS` exists
(`categories`, `similarPodcasts`, `episodeBreakdown`, `clipsHighlights`,
`topicsQuestions`, `deepDives`) BUT it is wired to the **legacy `ManualEditModal`**, and
the NEW pipeline has **no `podcast.*` entries** in `ai_prompt_registry`,
`SECTION_ADAPTERS`, `schemas/seeding`, `schemas/admin-ops` + worker policy, or
`debugFixtures`. So podcast generation through the new modal would 400 ("Unknown prompt
key") / throw ("no adapter").

---

## 2. THE prerequisite refactor — surface-aware hydration

`services/seeding/hydrateVariables.ts` `buildSeedVariables` is **nomination-shaped**: it
reads the `podcasts` row AND **hard-requires a nominee `profiles` row by `x_handle`**,
throwing `nominee profile not found` otherwise. The podcast surface has **no nominee**,
so this throws. This is the one non-wiring change and must come first.

**Target design (TDD):**
- Make hydration **derive the needed variables from the section's `declaredVars`** and
  fetch only what those require. Podcast sections declare podcast-level vars only
  (e.g. `podcast_name`, `podcast_description`, `podcast_categories`, `podcast_host`); no
  nominee lookup. Nomination sections keep their current vars (incl. `nominee_name` /
  `x_handle`).
- Keep **one** hydration framework (a var→resolver map, or per-surface resolvers behind
  one entry point) — not two parallel copies. Only fetch the nominee profile when a
  declared var actually needs it.
- Fail with a clear error only when a *declared* var can't be resolved.
- Tests in `services/seeding/__tests__/hydrateVariables.test.ts`: nomination unchanged;
  podcast resolves with NO nominee; a podcast section never triggers a profile lookup.

This unblocks every podcast `.declaredVars`.

---

## 3. The sections to build

The user wants podcast **description, categories, host & socials** — **batched**, with
the admin **picking which to take/leave** (that's just Configure section-select + Review
per-row keep/delete — already supported). These are **single-row updates to the
`podcasts` table**, not row-list inserts:

| Section | Output shape (seed schema) | Write target | Review component |
|---|---|---|---|
| `description` | `{ description: string }` | UPDATE `podcasts.description` by id | single-item textarea (like `why_this_matters`) |
| `categories` | `{ categories: string[] }` (75-slug taxonomy, `constants/categories.ts`) | UPDATE `podcasts.categories` (TEXT[]) | multi-select / chips picker (pick-and-choose) |
| `host_and_socials` | `{ host: string, host_x_handle?: string, social_links: {name,url}[] }` | UPDATE `podcasts.host`, `host_x_handle`, `social_links` (JSONB) | field-set + small social_links list |

Notes:
- These are **single-item sections** (`review.singleItem = true` where applicable) →
  on save they UPDATE the one `podcasts` row. `categories` is a list but still a single
  field update (the whole array). Decide whether host+socials is one section or split.
- **Write path:** add a `podcasts` UPDATE policy. The existing admin-ops/write policy is
  oriented to seeded row tables — you'll add a `podcasts` entry to `WRITE_TABLE_POLICY`
  with an **update** action matchable by `id`, and a `.strict()` update schema in
  `schemas/admin-ops/podcasts.ts` covering exactly `{ id, description?, categories?,
  host?, host_x_handle?, social_links? }`. `formatRows` builds the update keyed by
  `podcast_id`. (Confirm RLS/grants — `podcasts` is not a worker-only table; the worker
  uses service-role.)
- **Existing podcast sections** (`similarPodcasts`, `episodeBreakdown`,
  `clipsHighlights`, `topicsQuestions`, `deepDives`, the legacy `categories` → rewire):
  decide per section whether to migrate onto the new pipeline now or leave on the legacy
  `ManualEditModal` until later. They currently target `podcast_section` /
  `podcast_embedded_media` / `topics`. Migrating each = the same recipe below.

---

## 4. Per-section recipe (the 11 steps, podcast flavor)

For each new podcast section (`CLAUDE.md → "Adding a new seeding section"`):
1. **Output schema** — `schemas/seeding/<section>.ts` (zod, export from index).
2. **Prompt registry** — `constants/ai_prompt_registry.ts`: add `PromptKey`
   `'podcast.<section>'` + `{ outputSchema, declaredVars }`.
3. **Prompt row** — migration inserting the active `ai_prompts` row with `{{token}}`
   templates matching `declaredVars`. **Do NOT embed the JSON schema in the prompt text**
   — `generateStructured` appends it at generation time. Run
   `MIGRATION_BASE=dLogos npm run migrations:check-order`.
4. **Hydration** — ensure `buildSeedVariables` (now surface-aware) produces every
   declared var for the podcast surface.
5. **Write schema** — `schemas/admin-ops/podcasts.ts` `.strict()` (insert/update);
   export from index. Field set must match `formatRows` output exactly.
6. **Worker policy** — `ops-runner/src/services/writes/policy.ts`: `WRITE_TABLE_POLICY`
   entry for `podcasts` (action `update`, matchable `id`) + a worker test.
7. **Row formatter** — `constants/seedSectionRegistry.ts`: `SeedSection`
   (`promptKey`, `table: 'podcasts'`, `action: 'update'`, `onConflict`/match by id,
   `formatRows` validating the seed schema and stamping constants server-side).
8. **Client adapter** — `components/admin/sections/sectionAdapters.ts`: `resultToRows`
   (single-item → `[result]`) / `rowsToData`.
9. **Registry membership** — add to `PODCAST_SECTIONS` with its review component
   (built on `makeRowReview` or a custom single-item component over primitives).
10. **Debug fixture** — `ops-runner/src/services/structured/debugFixtures.ts`: a
    schema-valid dummy for the new `PromptKey` (build-enforced by `debugFixtures.test.ts`).
11. **Admin tracker** — `components/admin/seedingTracker/sections.ts` + the
    `get_admin_seeding_overview` RPC migration (drop-and-recreate) if newly seedable.

---

## 5. Wiring (mostly this)

- **Mount points.** Today `components/admin/AdminEditButton.tsx` mounts `SeedingModal`/
  `ManageModal` only for the **nomination** context. Add a **podcast-page** entry that
  mounts them with `surface="podcast"` + a podcast `ModalContext` (lazy, `ssr:false`).
  Find the podcast page admin controls (the podcast page under `pages/podcasts/[slug]/`)
  and wire the trigger.
- **Context widening.** `ModalContext` already has `podcast_id`, `podcast_name`,
  `podcast_description?`. Populate `podcast_description` (and any host/category fields)
  at the mount site so copy-prompt fills them; widen `PodcastInfo`
  (`components/admin/AdminEditButton.tsx`) if needed — it currently lacks `description`.
  (Tech-debt item.)
- **Save endpoint.** Podcast saves go through the same `/api/v2/admin/manage` (or
  `/api/v2/admin/seed?action=save`) → ops-runner `/admin/write` with the new `podcasts`
  policy. No new endpoint expected.
- **No new primitives** expected — reuse `SectionCardReview`, `SectionBody`,
  `RowListEditor`/`makeRowReview`, `PasteFromLLMPopover`, `useSectionSaves`,
  `useSeedRunner`.

---

## 6. Gotchas & learnings (will save you hours)

- **The worker appends the output JSON schema at generation time** (`generateStructured`
  in `ops-runner/src/services/structured/index.ts`). So prompt rows DON'T need the schema
  inline; generation returns the right shape from a thin prompt. (The copy-prompt path
  replicates this client-side via `promptPaste.formatPromptForClipboard` →
  `zodToJsonSchema(promptRegistry[key].outputSchema)`.)
- **`FullScreenModal` swallows bubble-phase `pointerdown`** (to stop modal clicks leaking
  through the React portal). Any nested Radix dismiss-layer (popover/dropdown/select —
  e.g. a categories multiselect) needs **capture-phase** outside-click handling, like
  `PasteFromLLMPopover` does. Don't rely on Radix's default outside-dismiss inside the
  modal.
- **Single-item vs row-list:** single-item sections (`description`, `host_and_socials`)
  REPLACE their draft (paste/seed apply `[result]`); row-list sections APPEND. See how
  `why_this_matters` / `singleItem` is handled in `ReviewStep` / `ManageModal` +
  `PasteFromLLMPopover`.
- **New rows render in the dashed "New (unsaved)" card and append to the bottom +
  scroll** — owned by `RowListEditor`. Footer "Add" actions APPEND (`addOne` /
  per-section `apply`).
- **Client-side variable hydration is acceptable for copy-prompt** (admin verifies in an
  external LLM); real generation always re-hydrates server-side.
- **Guardrails/debug are env-gated by `app_configs.environment`** — in non-prod, seeding
  runs in DEBUG by default (dummy fixtures, no LLM cost). Add a debug fixture per new
  prompt key or the build-enforced test fails.
- **Migrations** must pass `MIGRATION_BASE=dLogos npm run migrations:check-order`
  (timestamp later than `main`/`develop` heads). New worker-only tables are service-role
  only; `podcasts` already exists (don't re-grant).
- **Error display is unified** in `SectionCardReview` via the `failure`
  `{ message, clipboardText }` prop (copy-error button: click=copy detail, hover=message
  tooltip). Feed podcast save/gen failures through it; use `errors` only for per-row zod.

---

## 7. Verification / Definition of Done

- Every podcast section: generates (debug + real), reviews/edits, and batch-saves;
  Copy-prompt / Paste-from-LLM works per section; admin can pick which sections to
  generate and which items/fields to keep.
- `npx tsc --noEmit` (app) green; `cd ops-runner && npm run typecheck && npm test` green;
  app jest for touched areas green; `next lint` clean on changed files.
- `docs/features/seeding/architecture.md` updated for the podcast surface; resolved tech-debt
  items checked off (surface-aware hydration; podcast pipeline pieces; `podcast_description`
  on `PodcastInfo`).
- TDD throughout (write the failing test first, esp. hydration + worker policy + debug
  fixtures). Commit incrementally.

---

## 8. Open tech-debt to optionally fold in (see `docs/tech-debt.md`)

- Surface-aware hydration (this plan, §2) — **do first**.
- `podcast_description` not on `PodcastInfo` — widen it so copy-prompt fills it.
- Per-section `SaveStatusBadge` drift (review pill vs manage plain "saved").
- Remove dead `POST /jobs/:type` ops-runner route.
- Delete commented Phase-7 paste stack in `useSeedingFlow.ts`.
- Retire legacy podcast modal paths (`SeedPageModal`, `SectionSeedDialog`,
  `ManualEditModal`, `PasteFromClaudeDrawer`, `utils/ai/parsers`) **per section** as you
  migrate each onto the new pipeline (they still have live importers — don't bulk-delete).

---

## 9. Kickoff prompt (paste into the new session)

> Implement seeding + admin-management for **podcast pages**, reusing the nomination
> foundation. Read `docs/superpowers/plans/2026-06-29-podcast-seeding-manage-handoff.md`
> first (full context), plus `docs/features/seeding/architecture.md`, `docs/features/admin-ops/architecture.md`,
> the "Adding a new seeding section" recipe in `CLAUDE.md`, and the podcast items in
> `docs/tech-debt.md`. Branch off `develop` (after PR #1911 merges). Use TDD; commit
> incrementally.
>
> **Goal:** full parity with the nomination page in BOTH the Seed modal (Configure →
> Generate → Review → Save) and the Manage modal — batched, with the admin picking which
> sections to generate and which items/fields to keep. Reuse the existing primitives,
> data layer, registries, and the `PasteFromLLMPopover` / unified `SectionCardReview`
> failure pill. Expect NO new primitives.
>
> **Do FIRST (the one refactor):** make `services/seeding/hydrateVariables.ts`
> surface/section-aware — derive vars from each section's `declaredVars`, fetch only
> those, and do **no nominee lookup** for podcast sections (today it throws without
> `x_handle`). One shared hydrator, TDD'd.
>
> **Sections (single-row updates to `podcasts`):** `description` → `podcasts.description`;
> `categories` → `podcasts.categories` (TEXT[], taxonomy in `constants/categories.ts`,
> multi-select pick-and-choose); `host_and_socials` → `podcasts.host` / `host_x_handle` /
> `social_links` (JSONB). Add a `podcasts` UPDATE entry to the worker `WRITE_TABLE_POLICY`
> + a `.strict()` `schemas/admin-ops/podcasts.ts`. Then decide which existing podcast
> registry sections (`similarPodcasts`, `episodeBreakdown`, `clipsHighlights`,
> `topicsQuestions`, `deepDives`, legacy `categories`) to migrate onto the new pipeline
> vs leave on `ManualEditModal`.
>
> **Per section:** the 11-step recipe — seed schema → `ai_prompt_registry` (`podcast.*`)
> → `ai_prompts` migration (thin prompt; the worker appends the schema) → hydration var
> → `schemas/admin-ops` `.strict()` → worker policy + test → `seedSectionRegistry`
> `formatRows` (server-stamped) → `sectionAdapters` → `PODCAST_SECTIONS` + review
> component (single-item over primitives) → `debugFixtures` (build-enforced) → admin
> tracker.
>
> **Wiring:** add a podcast-page mount of `SeedingModal`/`ManageModal` (lazy, ssr:false,
> `surface="podcast"`); widen `PodcastInfo` + modal context with `podcast_description`
> (and host/category fields) so copy-prompt fills them. Note the `FullScreenModal`
> capture-phase gotcha for any nested dropdown/multiselect (see `PasteFromLLMPopover`).
>
> **Done =** every podcast section generates (debug + real), reviews, batch-saves;
> copy/paste works per section; `tsc` + app/ops-runner tests + `next lint` green;
> `seeding.md` updated; tech-debt items checked off.
