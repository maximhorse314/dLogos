# Nomination Page AI Seeding — Design Spec

**Date:** 2026-04-15
**Branch:** `feature/bld-1887` (or follow-on `feature/nomination-seeding`)
**Status:** Approved for plan

## 1. Goal

Give dLogos admins a one-click way to seed all the content-heavy sections of an individual nomination page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) with AI-generated starter content, mirroring the existing V3PodcastPage seeding flow (`SeedPageModal` + per-section pencils). Claude is the new model provider for all Claude-based sections; the existing OpenAI GPT-5 "Why This Matters" endpoint is reused as-is.

Out of scope: social-proof X-post discovery (N4), Conversation Preview (N10), Argument Map, Heat Meter, Host's Take, Rally Your Community, If You Liked This, bulk "seed every nomination" tool, porting the existing GPT-5 WTM endpoint to Claude, Airtable-editable prompts.

## 2. Scope — five sections

Sourced from `nomination-page-seeding-prompts.md`:

| # | Section | Prompt | Target table(s) | Web search |
|---|---|---|---|---|
| N1 | Why This Matters | existing | `podcast_nomination_metadata.why_this_matters` | GPT-5 built-in |
| N2 | Topics & Questions (Shape What Gets Discussed) | new | `topics` (+ `topic_votes` untouched) | Yes |
| N5 | Seed comments (What People Are Saying) | new | `topic_comments` under a pinned topic | No |
| N6 | Updates | new | `nomination_updates` | Yes |
| N7 | Key Catalysts | new | `nomination_catalysts` | No |

## 3. Architecture

Three layers:

### 3.1 Shared Claude client — `utils/claudeClient.ts` (new)

Thin wrapper over `@anthropic-ai/sdk` (new dependency). Provider-shaped, not feature-shaped.

```ts
export type ClaudeCallOptions = {
  system: string;            // static; gets cache_control: ephemeral
  user: string;              // per-call dynamic input
  webSearch?: boolean;       // enables server web_search tool
  model?: string;            // default: claude-sonnet-4-6
  maxTokens?: number;        // default: 4096
};
export type ClaudeResult = {
  text: string;
  tokenUsage: { input: number; output: number; cacheRead: number; cacheCreate: number };
};
export async function createClaudeCompletion(opts: ClaudeCallOptions): Promise<ClaudeResult>;
```

- System block carries `cache_control: { type: "ephemeral" }` so parallel / back-to-back calls within the 5-minute TTL hit cache. Sections don't share system prompts, so the win is cross-retry and cross-batch, not cross-section.
- Web search uses Anthropic's current GA `web_search_*` server tool, opted in per call.
- Returns plain text. Structured parsing lives in per-section parsers.

### 3.2 Admin API endpoints — `pages/api/v2/admin/seed-nomination/`

Five endpoints, all with identical request/response contracts so the UI can `Promise.allSettled` fan-out:

```
POST /api/v2/admin/seed-nomination/<section>
body: { podcast_id: uuid, x_handle: string, force_regenerate?: boolean, prompt_override?: string }
resp: { success: boolean, data: { section: string, items_created: number,
                                  items_skipped: number, warnings?: string[],
                                  token_usage?: {...} } }
```

Endpoints:
- `why-this-matters.ts` — thin uniform-contract proxy that forwards to the existing `POST /api/v2/admin/why-this-matters/generate`. ~20 lines; no new logic. Exists purely so the UI orchestrator treats all five sections identically.
- `topics-questions.ts` — Claude + web search. Writes 5 topics + 5 questions to `topics`.
- `seed-comments.ts` — Claude, no web. Writes 3–4 comments to `topic_comments`.
- `updates.ts` — Claude + web search. Writes 1–3 rows to `nomination_updates`.
- `catalysts.ts` — Claude, no web. Writes 3–5 rows to `nomination_catalysts`.

Endpoint template (mirrors `why-this-matters/generate.ts`):

1. `withApiSecurity` — POST only, `requireAuth: true`, `rateLimit: { maxRequests: 20, windowMs: 60_000 }`.
2. Admin check via `getDeepAuthUserIds` + `isDLogosEmail(email)`.
3. Zod validate body.
4. `normalizedHandle = formatTwitterHandle(x_handle)`.
5. Idempotency check: if `!force_regenerate` and any `is_ai_seeded=true` row exists for this nomination in the target table, return with `items_skipped > 0` and `items_created = 0`.
6. `buildNominationContext({ supabase, podcast_id, x_handle })` — shared helper that loads podcast + nominee profile + host profiles once.
7. `createClaudeCompletion({ system, user, webSearch })`.
8. Parse Claude output through the section-specific parser → typed objects.
9. If `force_regenerate`: delete `is_ai_seeded=true` rows for this nomination in the target table.
10. Insert rows, tagging `is_ai_seeded=true`, `seeded_at=now()`, `creator_id = seederProfileId`.
11. Return `successResponse({ section, items_created, items_skipped, warnings, token_usage })`.

Shared helpers under `utils/seedNomination/`:
- `context.ts` → `buildNominationContext(...)` (podcast + nominee + host loader).
- `seeder.ts` → `getSeederProfileId(supabase)` with in-process memo. Looks up `profiles` by `x_handle = '@dlogosxyz'`. Throws a clear 500 if missing — never falls back to the calling admin.
- `idempotency.ts` → `skipIfAlreadySeeded`, `purgeAiSeeded` primitives.
- `prompts/<section>.ts` → one file per section exporting `{ SYSTEM, buildUser(context) }`. Bodies are ports of N2/N5/N6/N7 from the Downloads doc with placeholders (`{{nominee_name}}`, `{{podcast_name}}`, `{{host_name}}`, `{{zeitgeist}}`) filled by `buildNominationContext` output. Each user prompt appends a strict JSON output-schema instruction so Claude returns JSON we parse with Zod.
- `parsers.ts` → one Zod schema + parser per section; returns `{ items, warnings }` and never throws on partial output (bad items become warnings).

Logging convention: `console.log("[seed-nomination/<section>] ...")`, matching existing endpoints.

### 3.3 Admin UI — three entry points, one modal

- **Main modal — `components/admin/SeedNominationModal/SeedNominationModal.tsx` (new).** Structural clone of `SeedPageModal`. Three-step stepper (Configure → Seeding → Review), checkbox-per-section (all checked by default), `force_regenerate` toggle, `Promise.allSettled` fan-out to the 5 endpoints, minimize-to-`SeedingFloatingButton`, per-task status/elapsed/token-usage. No prereq ordering — each task is independent.
- **Entry 1 — Admin dashboard AI tab:** new `NominationSeedingSection.tsx` next to `WhyThisMattersGeneratorSection.tsx`. Podcast combobox (reuse the one in `WhyThisMattersGeneratorSection`) + x_handle dropdown of that podcast's nominations + "Seed Page with AI" button → opens `SeedNominationModal` with `{ podcast_id, x_handle }` prefilled.
- **Entry 2 — Page-level:** extend the existing `AdminEditButton` (already rendered on the nomination page at line 2681) with a new "Seed with AI" menu item that opens `SeedNominationModal` for the current nomination.
- **Entry 3 — Per-section pencils:** five sections each get a small `Pencil` button → `Popover` with "Edit Manually" / "Seed with AI". "Seed with AI" opens the existing `components/admin/SectionSeedDialog.tsx` with the corresponding `seedEndpoint`.

| Section (component) | Manual edit | Seed endpoint |
|---|---|---|
| `NominationContextSection` | `NominationContextEditModal` (exists) | `/seed-nomination/why-this-matters` |
| `ShapeDiscussionSection` | New `TopicsQuestionsEditModal` (or link into existing add-topic flow) | `/seed-nomination/topics-questions` |
| "What People Are Saying" | — (may need initial rendering; see §5) | `/seed-nomination/seed-comments` |
| `NominationUpdatesSection` | Existing "Post First Update" + new pencil | `/seed-nomination/updates` |
| `NominationCatalystsSection` | `NominationCatalystManager` (exists) | `/seed-nomination/catalysts` |

Admin visibility uses the existing `isAdmin = isDLogosEmail(email)` computed on the page (line 1617) — no new auth.

Pencil placement shared via new `components/admin/AdminSectionControls.tsx` (tiny, ~40 lines). Both nomination sections and — as a later refactor outside this scope — V3PodcastPage can consume it.

## 4. Data model

### 4.1 Reused tables (no schema changes to existing columns)

- `podcast_nomination_metadata.why_this_matters` — N1 writes (via existing endpoint).
- `topics`, `topic_votes` — N2 output. Seed topic also used as anchor for N5 comments (§4.3).
- `topic_comments` — N5 output.
- `nomination_updates` — N6 output.
- `nomination_catalysts` — N7 output.

### 4.2 One new migration — `is_ai_seeded` + `seeded_at`

File: `supabase/migrations/<timestamp>_add_ai_seeded_flags.sql`.

Adds to each of `topics`, `topic_comments`, `nomination_updates`, `nomination_catalysts`:
- `is_ai_seeded BOOLEAN NOT NULL DEFAULT FALSE`
- `seeded_at TIMESTAMPTZ NULL`

Rationale:
- Transparency requirement from the prompts doc (N5: comments "clearly attributed to dLogos editorial team, not astroturfed as organic fan comments").
- Enables idempotency (re-seed deletes only seed rows, never human-authored ones).
- Enables a "Seeded by dLogos" pill in the UI.

### 4.3 Nomination-scoping of seeded topics & pinned-topic pattern for N5

Every seeded topic from N2 MUST be scoped to the specific nomination (not just the podcast) by setting `topics.nomination_id`. Without this, seeded topics would leak into sibling nominations on the same podcast. Same rule for the pinned topic used for N5 comments.

`topic_comments.topic_id` is NOT NULL, so N5 comments need a parent topic. Approach: create (or reuse on re-seed) a single pinned topic per nomination:

```
{ title: "What People Are Saying",
  type: "statement",
  nomination_id: <nomination row id>,
  podcast_id, speaker_x_handle: normalizedHandle,
  creator_id: <@dlogosxyz profile id>,
  is_ai_seeded: true,
  description: null }
```

N5 attaches all seed comments to this topic. The nomination page's "What People Are Saying" comment list queries comments by this pinned topic. This keeps data flat and avoids a new table.

### 4.4 `nomination_updates` unique constraint — verify first

Explore report indicated `nomination_updates` has `UNIQUE (podcast_id, x_handle)`. If true, N6 cannot insert 3 updates. Verification step in the implementation plan: inspect the table DDL. If the unique exists, drop it in the same `add_ai_seeded_flags.sql` migration — timeline feeds are inherently multi-row, and the existing API already supports GET-list semantics. If the unique does not exist, no change needed.

### 4.5 Attribution — `@dlogosxyz`

All AI-seeded rows with an author column (`topics.creator_id`, `topic_comments.author_id`, `nomination_catalysts.created_by`) reference the `profiles` row with `x_handle = '@dlogosxyz'`. `nomination_updates` has no author column. If the `@dlogosxyz` profile is missing in a given environment, endpoints return a 500 with a clear message — no silent fallback.

### 4.6 Idempotency semantics (all sections)

- `force_regenerate: false` (default): if any `is_ai_seeded = true` row exists for this `(podcast_id, x_handle)` in the target table, return without calling Claude and report `items_skipped`.
- `force_regenerate: true`: delete all `is_ai_seeded = true` rows for this nomination in the target table, then insert freshly. Never touches rows where `is_ai_seeded` is false or NULL.

### 4.7 UI — "Seeded by dLogos" pill

`components/ui/atoms/SeededBadge.tsx` (new, ~15 lines). Rendered in each section's list-item component when `is_ai_seeded === true`. Shared atom, not a per-section duplicate.

## 5. Open verification items (plan-time, not design-time)

Items that affect a small number of implementation steps but not the overall architecture. The implementation plan resolves them before writing code that depends on them.

1. Does `nomination_updates` actually have `UNIQUE (podcast_id, x_handle)` today? If yes → drop it in the migration. If no → no change.
2. Does the nomination page already render a "What People Are Saying" comment thread? If yes → N5 just needs the pinned-topic convention. If no → plan adds a small rendering task (list comments under the pinned topic in the relevant section of the page).
3. Which table does `topics.nomination_id` reference — `podcast_nomination(id)` or `podcast_nomination_votes(id)`? Exploration suggested the latter. The endpoints need to pass whichever ID the FK expects. Resolve by inspecting the migration that created the column. This affects N2 (seeded topics) and the N5 pinned topic.
4. Is there a FK / check on `topics.speaker_x_handle` format? Project memory says `x_handle` is stored with `@` prefix via `formatTwitterHandle` — confirm this holds for `topics.speaker_x_handle` and keep the same convention.

## 6. Testing & rollout

### 6.1 Testing

- **Type check:** `npx tsc --noEmit` must pass (project convention).
- **Manual e2e:** run `npm run dev`, log in as a dLogos-email admin, seed one real nomination end-to-end, verify DB rows in all five target tables and UI rerender of the five sections.
- **Error paths:** send a malformed `/seed-nomination/topics-questions` body and confirm 400; temporarily set a bogus `ANTHROPIC_API_KEY` and confirm one section fails while siblings still succeed (proves `Promise.allSettled` behavior).
- **No Claude mocking:** brittle, low value. Keep validation on real calls.
- **Parser units:** if a jest/vitest config is discovered during implementation, add targeted Zod-parser tests for each section. Otherwise, skip.

### 6.2 Rollout

Single PR, commits in order:

1. Migration: `is_ai_seeded` + `seeded_at` on the four tables (+ conditional drop of `nomination_updates` unique).
2. `@anthropic-ai/sdk` dependency + `utils/claudeClient.ts` + `utils/seedNomination/`.
3. Five endpoints under `pages/api/v2/admin/seed-nomination/`.
4. `SeedNominationModal`, `SeededBadge`, `AdminSectionControls`.
5. Wire pencils into the five sections; extend `AdminEditButton` with "Seed with AI".
6. `NominationSeedingSection` in the admin AI tab.

No feature flag. UI is admin-gated by `isDLogosEmail`, so non-admins never see the controls.

Env var: `ANTHROPIC_API_KEY` added to `.env.example` and production.

## 7. DRY / convention compliance summary

- Reuses `withApiSecurity`, `successResponse` / `errorResponse`, `formatTwitterHandle`, `isDLogosEmail`, `getDeepAuthUserIds`, existing Zod patterns, existing `SectionSeedDialog`, existing `AdminEditButton`, existing `SeedingFloatingButton`, `backgroundSeedTasks` pattern from V3PodcastPage.
- New abstractions limited to one directory (`utils/seedNomination/`), one shared admin atom (`AdminSectionControls`), one shared UI atom (`SeededBadge`), and one shared provider wrapper (`utils/claudeClient.ts`) — no duplicated prompt/parsing logic across endpoints.
- Endpoint contracts are identical across sections so the UI orchestrator has zero per-section branching.
- Existing `why-this-matters/generate.ts` endpoint is untouched; the new `seed-nomination/why-this-matters.ts` is a 20-line proxy for contract uniformity.

## 8. Explicit non-goals

- Not building: N4 (social proof X-post discovery), N10 (Conversation Preview), Argument Map, Heat Meter, Host's Take, Rally Your Community, If You Liked This, Pledge. These require new tables and substantial new UI and are documented but out of scope.
- Not building: bulk "seed every nomination on the platform" — follow-up.
- Not porting: existing GPT-5 WTM endpoint to Claude.
- Not introducing: Airtable-managed prompts, a job queue, feature flags.
