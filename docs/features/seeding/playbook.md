# Playbook: seeding

Admin AI seeding: SeedingModal → the seeding Server Actions (`app/_shared/admin/seedingActions.ts`, over `services/seeding`: `submitGenerate`, `submitManageSave`, `pollSeedJob`, `pollManageJobs`) → ops-runner. Architecture:
`docs/features/seeding/architecture.md`, `docs/features/admin-ops/architecture.md`.

Target: seeding is the first feature behind the app's ops-runner service; new seeding callers
call its functions, not ops-runner's HTTP API
([services.md §0](../../playbooks/services.md#0-services-own-the-business-logic);
migration order in `docs/tech-debt.md`).

### Prompt management

Prompt management (list / get / upsert) lives in `services/seeding` (`listPrompts`, `getPrompt`,
`savePrompt`, `prompts.ts`, Drizzle), called by the hub's Server Actions (`app/_shared/admin/seedingActions.ts`; the list for podcast managers too, a save
for dLogos admins only). The worker only reads
the active `ai_prompts` row at generation time. There is no versioning — PUT is an
**upsert**: it edits the active row in place if the key has one, otherwise it
**creates** the active row (version 1, active) so an admin can author a prompt for a
registry key whose DB row was never seeded. The editor reflects this: a key with no
row shows "not found" and is editable (Save creates it), never an infinite spinner.
No `create_ai_prompt_version` RPC or version branching.

### Admin Seeding Tracker

The admin dashboard has a **Seeding** tab (`components/admin/SeedingTrackerSection.tsx`) that shows which pages have which sections seeded. When adding a new seedable field/section to a podcast, nomination, or speaker page, you MUST also:

1. Add the section to `lib/admin/seedingTracker/sections.ts` (re-exported at `components/admin/seedingTracker/sections.ts`) under the appropriate page type (`podcast` | `nomination` | `speaker`).
2. Add its flag to the two reads (no migration; the RPCs they replaced are no longer called): the
   page list in `services/seeding/overview.ts` (the `get_admin_seeding_overview` port on the query
   builder: one entry in that kind's flags object, `pf` / `nf` / `sf`, from which `section_flags`,
   `sections_seeded` and `sections_total` follow; a new CTE for its newest row if it needs one, keyed
   by `(podcast_id, nominee_profile_id)` for a nomination, with a computed-column alias unique across
   the query) and one page's checklist in `services/admin/hub/seeding.ts` (`seedingStatus`, the
   `get_admin_seeding_status` port). Both match people by profile id, never handle. Add the new
   section's case to the overview's PGlite test (`productApi.pglite.ts`).
3. Include the section's `created_at` / `seeded_at` in the `GREATEST(...)` aggregate for `last_seeded_at` (overview) and its timestamp in the checklist's flags.

This keeps the admin tracker in sync with what's actually seedable.

### Seeding modal rollout (transitional state)

The canonical seeding UI going forward is the **unified `SeedingModal`**
(`components/admin/seeding/SeedingModal.tsx`, with its `useSeedingFlow.ts`,
`seedClient.ts`, and `steps/`) — the full-screen Configure → Generate → Review flow
over `useSeedRunner` → `submitGenerateAction` / `submitManageSaveAction` (`services/seeding`) → ops-runner.

It is **not yet rolled out everywhere.** As a deliberate production trial, the new
modal is currently wired to exactly **one** entry point: the **nomination page's
top-level admin pencil ("Seed with AI")** in `AdminEditButton.tsx`, reachable only
when a caller passes `onSeedNominationSuccess` — which only the nomination page
(`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) does. Everywhere else still
uses the legacy modals (`SeedPageModal`, `SeedNominationModal`, `SectionSeedDialog`),
which are **being retired** — do not extend them. When migrating another surface to
the new modal, mount `SeedingModal` (lazy, `ssr:false`) with `surface` +
`ModalContext`; it owns its own state and reloads on save (no `onSuccess`). Once a
legacy modal has no call sites left, delete it.

### Seeding guardrails & debug mode (non-prod only)

A debug mode + an admin-management kill-switch read from `app_configs` via
`services/appConfig` (`getSeedingGuardrails`) and enforced **server-side** in the admin
API routes (the chokepoint that calls ops-runner). "Env-gated" = gated by the
`app_configs.environment` **value** (`production` / `testnet` / `development`; the same
row the DB functions read), NOT `NODE_ENV`. **Production (`environment='production'`,
or missing) ignores all of them** — seeding on with the real LLM, admin-management on.
**Non-production** applies optional overrides on top of defaults (seeding **always on,
in DEBUG by default**; admin-management **enabled by default**). Keys:
`admin_management_disabled`, `ops_runner_seeding_debug` (default ON in non-prod; set
`false` for the real LLM). There is intentionally **no seeding kill-switch** — debug
already gives a zero-cost way to run seeding in non-prod. The read **fails safe** (a
read error behaves like prod). When `admin_management_disabled`, the route returns a
user-facing error and never calls ops-runner; when debug is on, `/ai/generate` gets
`debug:true` and ops-runner returns a schema-valid dummy fixture after a random 5–30s
delay. Never gate from the browser — the server route is authoritative.
Out-of-credits/quota/billing errors **fail fast, never retried**.

## Adding a new seeding section

Wiring a section into the new (ops-runner) seeding pipeline — the path behind the `SeedingModal` and `submitGenerateAction`:

1. **Output schema** — `schemas/seeding/<section>.ts`: a zod schema for what generation returns (and what the review component edits). Import only `zod`. Export it from `schemas/seeding/index.ts`.
2. **Prompt registry** — `constants/ai_prompt_registry.ts`: add the `PromptKey` and an entry `{ outputSchema, declaredVars }`. `declaredVars` must be a subset of the hydrated variables and match the tokens used by the seeded prompt template.
3. **Prompt row** — a migration inserting the active `ai_prompts` row(s), with `{{token}}` templates whose tokens equal the prompt key's `declaredVars`, plus `provider`/`model`/`model_params`/`tools`. Run `MIGRATION_BASE=dLogos npm run migrations:check-order`.
4. **Hydration** — `ops-runner/src/campaigns/seeding/hydrateVariables.ts`: ensure `hydrateVariables` produces a non-empty value for every declared var (its rows come from `services/seeding` `hydration.ts`; a new row field is added there). Hydration runs **entirely inside ops-runner** — the Next app (`services/seeding/jobs.ts`) just forwards identifying context (`podcast_id`/`x_handle`/`profile_id`), never a pre-hydrated `variables` map; ops-runner resolves the DB rows and hydrates right before the LLM call. This is single-sourced for both the admin-UI generate flow and campaign-activate's native seeding leg (below) — add a var resolver once, both flows get it.
5. **Write schema** — `schemas/admin-ops/<table>.ts`: a `.strict()` zod insert/update schema whose field set exactly matches the columns produced by `buildWriteOps`. Export from `schemas/admin-ops/index.ts`. Imported by ops-runner through `@/schemas/admin-ops`; add its Drizzle table to `WRITE_TABLES` (`ops-runner/src/services/writes/execute.ts`).
6. **Worker policy** — `ops-runner/src/services/writes/policy.ts`: add a `WRITE_TABLE_POLICY` entry (allowed `actions`, the insert/update schemas, `matchableColumns`). Add a worker test.
7. **Row formatter (admin review flow)** — `constants/seedSectionRegistry.ts`: a `SeedSection` `{ promptKey, table, action, scope, buildWriteOps }`. `buildWriteOps` reconciles the review UI's edit queue into `WriteOp[]`, stamping attribution (`ctx.attribution_id`) + constant columns server-side — never trust the client for those.
8. **Client adapter** — `components/admin/sections/sectionAdapters.ts`: `resultToRows`/`rowsToData` converting between the generation wrapper and the review-row array. The browser data layer is `hooks/queries/useSeedRunner.ts` (over the generic `hooks/queries/useBatchJobs.ts`); the section adapter's `resultToRows`/`rowsToData` plug into it.
9. **Registry membership** — make sure the section appears in `NOMINATION_SECTIONS` / `PODCAST_SECTIONS` with its review component.
10. **Debug fixture** — `ops-runner/src/services/structured/debugFixtures.ts`: add a schema-valid dummy payload for the new `PromptKey`. The `debugFixtures.test.ts` suite fails if any prompt key lacks a fixture or the fixture doesn't satisfy its `outputSchema`, so this is build-enforced — non-prod debug generation (and its emulation of the Generate→Review flow) depends on it.
11. **Admin tracker** — follow the "Admin Seeding Tracker" checklist above if the section is newly seedable.
12. **Campaign-ops auto-seed (if applicable)** — if the new-campaign activation flow (`ops-runner/src/queue/jobs/campaignActivate.ts` → `campaigns/seeding/runCampaignSeeding.ts`) should auto-seed this section too, add its `{ promptKey, table, action, onConflict?, formatRows }` to `ops-runner/src/campaigns/seeding/sections.ts` (a native, ops-runner-only counterpart to step 7 — writes the LLM's output straight to the DB, no review queue). A table whose rows have one add rule every writer shares is `action: "service"` with a `write` over that feature's service instead of the generic executor (catalysts: `services/catalysts` `addCatalysts`, since 2026-10-21) and its "does this already have data" check to `services/seeding/missing.ts` (with its section id in the scope's `*_SECTION_IDS`).

Design + rationale: `docs/archive/superpowers/specs/2026-06-17-nomination-seeding-ui-phase4-design.md` and the ops-runner seeding specs in `docs/archive/superpowers/specs/`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
