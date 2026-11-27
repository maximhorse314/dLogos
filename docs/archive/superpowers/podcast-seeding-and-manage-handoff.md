# Handoff — Podcast page Seeding + Admin Manage (two PRs)

> **Pre-spec scaffolding.** Start with `superpowers:brainstorming`, then replace this with
> `docs/superpowers/specs/<date>-podcast-*-design.md`. Delete this file once the specs land.

## Goal

Do for **podcast pages** what Phase C+D did for nomination pages, shipped as **two PRs**:

1. **PR 1 — Podcast page seeding.** Wire all `PODCAST_SECTIONS` through the **unified
   `SeedingModal`** pipeline (replacing the legacy `SeedPageModal` wizard), end-to-end:
   generate → review → batched save through `/api/v2/admin/manage`. This is the long-planned
   "Phase 7" of the seeding program ([[seeding-service-program-status]], [[phase7-kickoff]]).
2. **PR 2 — Podcast admin Manage modal.** A `PodcastManageModal` mirroring the nomination
   `ManageModal` (Phase D): content cards over `PODCAST_SECTIONS` + a Page-Layout card over the
   podcast `page_config`, editable section titles, optional hide-page — all over the same
   `/admin/manage` save path.

**Reuse everything from nominations.** The Phase C+D primitives, hooks, save service, API
route, registry pattern, and section-manifest pattern are all built — this is a second instance,
not a rebuild. The reference implementation is **PR #1908** (Phase D) on branch
`feature/admin-manage-modal-phase-d`; spec `docs/superpowers/specs/2026-06-27-admin-manage-modal-phase-d-design.md`,
plan `docs/superpowers/plans/2026-06-27-admin-manage-modal-phase-d.md`, arch
`docs/features/admin-ops/architecture.md`.

## Branch / integration (READ FIRST)

Podcast work **depends on Phase C+D code** (`ManageModal`, `useManageDrafts`, `PageLayoutCard`,
`EditableHeading`, `lib/nomination/sections.ts` manifest pattern, `services/admin/runSaveJob.ts`,
`/api/v2/admin/manage`, shared `PageConfigSchema`) — none of which is on `develop` yet. C+D live
on the integration branch **`integration/admin-modal-cd`** (Phase C merged; Phase D = PR #1908).

So: **branch the podcast work off `dLogos/integration/admin-modal-cd`**, not `develop`. Mirror the
C+D integration approach: an integration branch for podcast (e.g. `integration/admin-modal-podcast`
off `integration/admin-modal-cd`, or reuse the same integration branch once C+D merge), PR 1 →
PR 2 stacked, tested together before `develop`. **The git remote is named `dLogos`, not `origin`.**

## What's already there — REUSABLE AS-IS

- **`PODCAST_SECTIONS`** (`components/admin/sections/registry/podcast/`, 6 sections):
  `categories`, `similar_podcasts`, `episode_breakdown`, `clips_highlights`, `topics_questions`,
  `deep_dives` — each surface-tagged `podcast`, with `ai.promptKey`, `manage.loadRows` (4 of 6),
  `review.Component`. None disabled.
- **`SeedingModal` + `useSeedingFlow`** already branch on `surface === 'podcast'` and load
  `PODCAST_SECTIONS`. `AdminManageTrigger` and `ManualEditModal` also already handle `surface:
  'podcast'`.
- **Phase D save units** — `useSectionSaves` (page_config input variant), `deriveOpsQueue`,
  `RowListEditor`, `SectionCard(.Review)`, `FullScreenModal`, `EditableHeading`, `PageLayoutCard`,
  `useManageDrafts`, `ManageModal` (currently nomination-hardwired — generalize, see below).
- **`/api/v2/admin/manage`** + `services/admin/runSaveJob.ts` (content queue + page_config blob)
  + shared `PageConfigSchema` pattern in `schemas/admin-ops/`.
- **`EpisodeBreakdownSetup`** (`components/admin/manage/setups/`) + `EpisodeSearchPicker` — the
  `episode_breakdown` `ai.SetupComponent` (episode pick + transcript). `validateEpisodeBreakdownSetup`
  gates Generate on `episodeTitle` + `transcript`.
- **Podcast `EditPageLayoutModal`** (`components/podcast/v2/EditPageLayoutModal.tsx`) — fully built
  podcast layout editor (V2/V3 variants), already wired in `AdminEditButton` for `context="podcast"`.
  Port its logic into the new Page-Layout card (as Phase D did with the nomination one).

## What's podcast-specific that EXISTS (wiring/port needed)

- **`PodcastPageConfig`** — `interfaces/podcast.ts` (JSONB on the **`podcasts`** table, NOT
  `podcast_nomination_metadata`). TypeScript interface only — **no zod schema yet**. Fields:
  `hero` (stat toggles + activity speed + reorderable `hero_sections`), `sections:
  PodcastPageSection[]`, `featured_episode_guids`, `featured_episode_snapshot`, `page_variant`
  (V2/V3), `spotlight_data`, `similar_pods`, `additional_hosts`, `pledge_enabled`, `boost_enabled`.
- **Section ids** — `SECTION_IDS` (`interfaces/podcast.ts`): `community_highlights`,
  `guest_suggestions`, `topics_questions`, `latest_episodes`, `dive_deeper`, `spotlight`,
  `top_fans`. **Defaults** in `lib/podcast/defaults.ts` (`DEFAULT_V3_SECTIONS`, `DEFAULT_V2_SECTIONS`,
  `DEFAULT_V3_HERO`). Section labels are hardcoded inline in `EditPageLayoutModal`
  (`V2_SECTION_LABELS`/`V3_SECTION_LABELS`).
- **Podcast page** — `pages/podcasts/[slug]/index.tsx` → `V3PodcastPage` / `PodcastPageV2`,
  rendering `orderedSections.map(switch(section.id))`. No per-section title/subtitle editor; no
  hide-page; `getServerSideProps` has **no `readServerIdentity`/admin SSR** (admins refresh
  client-side).
- **`AdminEditButton` podcast context** — has Edit Layout, pledge/boost toggles, "Seed the page",
  "Seed with AI" (→ **legacy `SeedPageModal`**, the old wizard), embed media, voters tools.
  `ManageModal` is lazy-imported but the "Manage page" item + mount are **gated `nomination`-only**.

## What's MISSING / NEW (the real work)

### Crux design problem (resolve in brainstorming) — the `podcast_section` save path
`categories`, `similar_podcasts`, `episode_breakdown` all save with **`save.target: 'podcast_section'`**,
which writes into **`podcasts.page_config`** (a JSON sub-field merge), NOT a row table. Today this
target has **no server handler**: no `SEED_SECTIONS` entry, nothing in `runSaveJob`/`/admin/manage`/
`/admin/seed`, no ops-runner policy. So podcast content seeding cannot save through the new pipeline
at all. This is the podcast analogue of how Phase D routed nomination `page_config` through
ops-runner — design it the same way: a shared zod schema + an ops-runner `podcasts` (or
`podcast_section`) write policy + a `runSaveJob` path, with a **merge** strategy for the JSON
sub-fields (categories/description/similar_pods/episode snapshot) so concurrent section saves don't
clobber each other or unrelated `page_config` keys (Phase D's clobber bug is the cautionary tale).

### PR 1 (seeding) concrete gaps
- **`podcast_section` handler** — shared schema + ops-runner policy (a `podcasts` table entry with
  the writable `page_config`/`categories`/`description` columns, or a dedicated `podcast_section`
  op) + a `runSaveJob` branch. Decide merge semantics for the JSON sub-fields.
- **`SEED_SECTIONS`** (`constants/seedSectionRegistry.ts`) — add `buildWriteOps` for the podcast
  sections (currently nomination-only). For `topics_questions` add the podcast-scoped insert
  (no `speaker_x_handle`).
- **`podcast_embedded_media` merge** — ops-runner policy is **insert-only**; `clips_highlights` +
  `deep_dives` use `mode:'merge'` (need `update`+`delete`, like Phase C added for nomination
  embedded_media). Add the actions + matchable columns.
- **`SeedingModal` wired for podcast in `AdminEditButton`** — add a dropdown item + conditional
  `SeedingModal` mount for `context==="podcast"` (replacing/over the legacy `SeedPageModal`),
  passing `surface="podcast"` and a `ModalContext` that **includes `podcast_slug`** (required by
  `categories`/`similar_podcasts` `loadRows`; not in base `ModalContext` today).
- **`episode_breakdown` hydration** — confirm the `SetupComponent` inputs (`episodeTitle`,
  `transcript`, `episodeGuid`, `episodeSnapshot`) flow through generate → save (snapshot/guid land
  in `page_config`). `hydrateVariables.ts` is nomination-only; podcast vars come from
  `podcastVars(ctx)` client-side — verify nothing server-side is missing.
- Retire/deprecate the legacy `SeedPageModal` for podcast once the unified modal covers it
  (additive first, like Phase D).

### PR 2 (manage) concrete gaps
- **Generalize `ManageModal`** — it's hardwired to `NOMINATION_SECTION_MANIFEST` + nomination
  sections. Either parameterize it by surface (manifest + registry + content-id list + page_config
  loader/saver injected) or fork a `PodcastManageModal`. Prefer **parameterize** (DRY; one modal,
  surface-driven) unless brainstorming finds the podcast page_config shape too divergent.
- **Podcast section manifest** — a `lib/podcast/sections.ts` mirroring `lib/nomination/sections.ts`
  (single identity source: ids, labels, default visibility/order, default titles, pinned/hidden,
  `manageSectionId` bridge). Collapse the inline `EditPageLayoutModal` labels + `lib/podcast/defaults.ts`
  into it. **Handle V2/V3** (`page_variant`) — decide whether the manifest covers both or the modal
  is V3-only.
- **Page-Layout card for podcast** — operate on `PodcastPageConfig.sections` + the `hero` block
  (stat toggles, activity speed, reorderable `hero_sections`). Richer than nomination's flat list.
- **`page_config` save for podcast through `/admin/manage`** — reuse the page_config save input but
  targeting `podcasts.page_config` (depends on the PR 1 `podcast_section`/`podcasts` write path).
- **"Manage page" entry** for `context==="podcast"` in `AdminEditButton` (ungate the existing
  nomination-only block; pass podcast `ModalContext` incl. `podcast_slug`).
- **Hide-page (optional, confirm with user)** — podcast page has no hide concept or SSR identity.
  Adding it means new `getServerSideProps` identity resolution (the podcast page lacks
  `readServerIdentity`) + a `page_config.hidden` flag + admin banner. Likely a Page-Layout toggle
  if wanted; flag as a scope question.

## Process (same as C/D)

1. `superpowers:brainstorming` — explore the code below, resolve the **`podcast_section` save
   design** (the crux), the **ManageModal generalize-vs-fork** decision, **V2/V3 handling**, the
   **two-PR split + sequencing** (PR 1 seeding establishes the save path; PR 2 manage composes it),
   and **hide-page scope**. One question at a time.
2. Spec(s) → `docs/superpowers/specs/` (likely one per PR), commit, user review.
3. `superpowers:writing-plans` → plan per PR.
4. `superpowers:subagent-driven-development` — per-task implement + spec/quality review, opus
   whole-branch review per PR. Dispatch implementers/reviewers with an explicit **"do not spawn
   sub-agents; implement/review directly"** instruction (sub-agent delegation chaining bit us in D).
5. Finish: integration branch off `integration/admin-modal-cd`; PR 1 then PR 2; test together,
   then to `develop`.

## Explore-first pointers
- `components/admin/sections/registry/podcast/*` (+ `_shared.ts` `podcastVars`, `index.ts` barrel)
- `interfaces/podcast.ts` (`PodcastPageConfig`, `SECTION_IDS`) · `lib/podcast/defaults.ts`
- `components/podcast/v2/EditPageLayoutModal.tsx` (port into the Page-Layout card)
- `pages/podcasts/[slug]/index.tsx` + `V3PodcastPage` / `PodcastPageV2` (section switch, SSR)
- `components/admin/AdminEditButton.tsx` (podcast branch: legacy `SeedPageModal`, the nomination-only
  Manage gate to extend)
- `constants/seedSectionRegistry.ts` (`SEED_SECTIONS` — add podcast) · `services/admin/runSaveJob.ts`
  (add the `podcast_section`/`podcasts` path) · `ops-runner/src/services/writes/policy.ts`
- **Templates to mirror:** `components/admin/manage/ManageModal/*`, `lib/nomination/sections.ts`,
  `schemas/admin-ops/podcastNominationMetadata.ts`, the Phase D spec/plan/arch docs.
- `components/admin/manage/setups/EpisodeBreakdownSetup.tsx` (+ `EpisodeSearchPicker`)

## Deferred / notes
- Legacy `SeedPageModal` removal (after the unified modal proves out) → tech-debt, additive first.
- Podcast `page_config` has no zod schema today — introduce one (shared, zod-only) as part of PR 1.
- The nomination Phase-D tech-debt (Tier-2/3 fold-in, deprecated-code removal, key-rename, inline-
  editor decoupling) is separate; don't conflate.
- Manual post-deploy verification for any hide-page / SSR behavior (not unit-testable).
