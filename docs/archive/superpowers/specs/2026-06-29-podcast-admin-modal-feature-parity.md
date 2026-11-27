# Spec — Podcast Admin Modal: Full Feature Parity

**Status:** Planned (design). **Author context:** follow-up to PR #1913
(`feature/podcast-seeding-manage`), which shipped the first 3 podcast sections
(`description`, `categories`, `host_and_socials`) on the unified Seed/Manage
pipeline. This spec defines the path to **full parity** — every podcast-page
editable behind ONE Seed modal + ONE Manage modal — plus **multiple hosts**.

Read alongside: `docs/features/seeding/architecture.md`, `docs/features/admin-ops/architecture.md`,
the "Adding a new seeding section" recipe in `CLAUDE.md`, and PR #1913.

---

## 0. Scope decisions (confirm before building)

Two forks set the size of this work. Defaults below are what the rest of the
spec assumes; flag if you want to redirect.

- **D1 — Consolidation target: FULL (build new; do NOT delete legacy yet).** One
  Seed modal + one Manage modal absorb **every** podcast-page editable: all
  content sections **and** `page_config` layout (visibility/order, hero, hide-page,
  pledge/boost). **Decision:** the legacy `SeedPageModal`, `EditPageLayoutModal`,
  `PodcastEmbeddedMediaManager`, `SetHostsPodcastModal`, and the per-page inline
  pencils are **left in place and kept working** for now — only **flagged
  `@deprecated` and recorded in `docs/tech-debt.md`** as the new modal reaches
  parity. Removal is a separate, later cleanup pass once the new path is proven in
  prod. Nothing is deleted in this work.
- **D2 — Hosts model: UNIFIED ARRAY (no migration).** The Manage/Seed UI edits
  one ordered hosts list `{ name, x_handle? }[]`. Persist **host #1** to the
  existing `podcasts.host` / `host_x_handle` columns (these drive the hero today),
  and **hosts #2..N** to `page_config.additional_hosts` (`{name, handle}[]`, the
  shape the page already reads). No new table; the hero keeps rendering exactly
  as it does now. (Alternative — a normalized `podcast_hosts` table — is cleaner
  long-term but a bigger migration and a hero-read change; deferred.)

---

## Build status (this branch)

- ✅ **Description / Categories** (PR #1913).
- ✅ **Multiple hosts** — `host_and_socials` edits a `hosts[]`; host #1 →
  `podcasts.host`/`host_x_handle`, #2..N → `page_config.additional_hosts` (merge),
  socials → `podcasts.social_links`. (§4)
- ✅ **`page_config` shallow-merge write primitive** — worker `merge` action +
  RPC + `PodcastPageConfigSchema`. (§2)
- ✅ **Similar podcasts** — `page_config.similar_pods` via merge (single-item
  wrapper over `SimilarPodsReview`). (§3c)
- ✅ **Community Highlights (clips) + Deep Dives** — podcast-level
  `podcast_embedded_media` (relaxed `x_handle`). (§3a)
- ✅ **Topics & Questions (podcast-level)** — `topics`, distinct id
  `podcast_topics_questions`. (§3b)
- ✅ **Layout card** — manage-only `page_layout` section: hide-page, section
  visibility + reorder, hero stat toggles + activity speed, pledge/boost, saved as
  one `page_config` merge (`lib/podcast/sections.ts` manifest + `PodcastLayoutReview`).
  `SeedSection.promptKey` is now optional; the seed flow filters to `ai` sections. (§3d)
- ⛔ **Only remaining: `featured_episode` / spotlight.** Needs (a) a generation-
  contract change to thread the **`sectionInputs`** (episode picker → `episodeGuid`,
  `episodeSnapshot`, `transcript`) from the modal into the generate request and
  merge them into the hydrated variables server-side (the deferred Phase-6 piece —
  `sectionInputs` state exists in `useSeedingFlow` but isn't sent to `/admin/seed`
  yet), and (b) the section itself (`spotlight_data` + `featured_episode_*` →
  `page_config` merge; reuse `EpisodeBreakdownReview` + `EpisodeBreakdownSetup`).

## 1. Current-state inventory (what's editable on a podcast page)

Every podcast-page editable, its data home, how it's edited TODAY, and the
target on the new pipeline. "Storage" is the source of truth the public page reads.

### Content

| Section | Storage | Edited today via | New-pipeline target | Status |
|---|---|---|---|---|
| **Description** | `podcasts.description` | new modal | `podcasts` UPDATE | ✅ shipped (#1913) |
| **Categories** | `podcasts.categories` (TEXT[]) | new modal | `podcasts` UPDATE | ✅ shipped (#1913) |
| **Host & socials** | `podcasts.host` / `host_x_handle` / `social_links` | new modal | `podcasts` UPDATE | ✅ shipped (single host) — **extend to N hosts** (§4) |
| **Similar podcasts** | `page_config.similar_pods` `[{slug,name,description}]` | legacy `similar_podcasts` (dead `podcast_section` target) | `podcasts.page_config` UPDATE | ⛔ to build |
| **Featured / Spotlight episode** | `page_config.featured_episode_guids` + `featured_episode_snapshot` + `spotlight_data` `{insights[],unansweredQuestions[]}` | legacy `episode_breakdown` (needs episode picker + transcript) | `podcasts.page_config` UPDATE | ⛔ to build (has a `SetupComponent`) |
| **Community Highlights (clips)** | `podcast_embedded_media` (`asset_type='media'`, `show_on_podcast=true`) | legacy `clips_highlights` | `podcast_embedded_media` insert/update/delete | ⛔ to build (policy exists) |
| **Deep Dive links** | `podcast_embedded_media` (`asset_type='link'`) | legacy `deep_dives` | `podcast_embedded_media` insert/update/delete | ⛔ to build |
| **Topics & Questions** | `topics` (`source='ai'`, podcast-level) | legacy `topics_questions` | `topics` insert/update/delete | ⛔ to build (policy exists) |

### Layout / configuration (`podcasts.page_config`, today via `EditPageLayoutModal` → `PATCH /api/v2/podcasts`)

| Capability | `page_config` field | Notes |
|---|---|---|
| Section visibility + order | `sections[] {id,visible,order}` | `SECTION_IDS` taxonomy |
| Hero stat cells | `hero.show_stat_{nominations,votes,questions,fans}`, `hero.show_stats` | |
| Hero sub-sections (order/visibility) | `hero.hero_sections[] {id:'stats'|'activity_feed',visible,order}` | V3 |
| Activity feed speed | `hero.activity_feed_speed` | |
| Preview cards | `hero.show_top_nominees`, `show_activity_feed`, `show_topics_questions`, `show_top_fans` | |
| Pledges | `pledge_enabled`, `pledge_amounts`, `pledge_description` | |
| Boost | `boost_enabled` | |
| Page variant | `page_variant` ('v3' / null) | |
| **Hide page** | *(none yet)* | **add `page_config.hidden`** for parity with nomination |
| Hero title/description overrides | `podcasts.hero_title` / `hero_description` (columns, not page_config) | |

### Out of scope / separate

- `SetHostsPodcastModal` — links a **speaker profile** to "hosts ⟨podcast⟩" via
  `/api/v2/admin/speakers/{handle}/hosts-podcast` (a profile↔podcast relation).
  **Not** the podcast hosts list; leave it alone.
- Bulk nominations / add-voters / embed-media manager for nominations — separate
  admin tools, not podcast page content.

---

## 2. The linchpin — writing `podcasts.page_config` through the pipeline

Three content sections (similar pods, featured/spotlight episode, additional
hosts) **and** the whole Layout card live in the single `page_config` JSONB
column. The ops-runner write path does **whole-column** updates, so N sections
each UPDATE-ing `page_config` independently would **clobber** each other.

**Design: one shared `pageConfigDraft` per modal (mirror nomination).** Exactly
as `useManageDrafts` already does for nomination (`pageConfigDraft` shared by the
Page-Layout card + title overrides, saved as ONE `page_config` entry):

- The modal holds one `pageConfigDraft: PodcastPageConfig`.
- Page-config-backed **content** sections (similar pods, featured episode,
  additional hosts) edit **their slice** of that shared draft, not a separate
  row array.
- The **Layout card** edits the layout slices of the same draft.
- Save emits **one** `page_config` write op (whole column), so no slice clobbers
  another.

**BUILT (this branch).** The merge primitive landed: ops-runner `merge` write
action (`services/writes/{validate,execute,policy}.ts`) → `merge_podcast_page_config`
SECURITY DEFINER RPC (`page_config = page_config || patch`, atomic),
`schemas/admin-ops/podcastPageConfig.ts` (`PodcastPageConfigSchema` +
`PodcastPageConfigPatchSchema`, incl. `hidden`). A section emits
`{ table:'podcasts', action:'merge', patch:{<its top-level key>}, match:{id} }`.

**Resolved design — page_config ARRAY sections use the single-item-wrapper
pattern.** A shallow `merge` **replaces** a whole top-level key, so an array key
(`similar_pods`, `additional_hosts`) must be saved as the COMPLETE final array,
not a row-by-row diff. Therefore page_config array sections are modeled as
**`singleItem`** sections whose `items[0]` holds the full array (e.g.
`{ similar_pods: [...] }`); `buildWriteOps` reads `items[0]` and emits one merge
op with the whole array. (This is exactly how `host_and_socials` already handles
its `hosts` list → `additional_hosts`.) Their review component is a thin
single-item wrapper rendering the inner list with `RowListEditor`. Do NOT model
them as plain row-list sections — `deriveOpsQueue` would only hand `buildWriteOps`
a diff, and merge would write a partial array.

Required pieces:

1. **`schemas/admin-ops/podcastPageConfig.ts`** — a `.strict()` zod
   `PodcastPageConfigSchema` (shared, zod-only) covering the full
   `PodcastPageConfig` shape (§1 layout table) **+ a new `hidden?: boolean`**.
   Mirror `schemas/admin-ops/nominationPageConfig.ts`.
2. **Worker policy** — extend the `podcasts` `WRITE_TABLE_POLICY` entry:
   add `page_config` to `updatableColumns`, validated against
   `PodcastPageConfigSchema`. (The entry already exists from #1913.)
3. **A podcast `page_config` save entry** — analogous to nomination's
   `runPageConfigSaveJob`, but a `podcasts` UPDATE matched by `id` (no
   `(podcast_id,x_handle)` upsert). Likely a `podcast_page_config` synthetic
   section id in the save path, or extend `runContentSaveJob` to accept a
   whole-`page_config` op.
4. **`hidden` enforcement** — `getServerSideProps` for the podcast page returns
   `notFound` for non-admins when `page_config.hidden` (admins get a banner),
   matching the nomination `page_config.hidden` behavior.

> **Embedded-media & topics sections do NOT touch page_config** — they write
> their own tables (`podcast_embedded_media`, `topics`), whose policies already
> exist. They follow the normal per-section `buildWriteOps` path.

---

## 3. Per-section build plan (the 11-step recipe, per section)

Each ⛔ section follows `CLAUDE.md → "Adding a new seeding section"`. Grouped by
write target because that determines the heavy lifting.

### 3a. `podcast_embedded_media` sections — `clips_highlights`, `deep_dives`
Closest to the nomination `embedded_media` section (same table, same
`MediaLinksReview`, same `EmbeddedMediaItemSchema`).

> **Resolved decision — `x_handle` on podcast-level media.** The admin-ops
> `podcastEmbeddedMediaInsertSchema` currently requires `x_handle` (min 1) — fine
> for nomination media, but **podcast-page** clips/deep-dives are not nominee-scoped.
> Relax `x_handle` to `.nullish()` in that insert schema (nomination callers always
> send it, so this is purely additive) and have the podcast `SeedSection` stamp
> `x_handle: null` + `show_on_podcast: true`. Confirm the DB column is nullable
> (it is for podcast-level rows) and the `(podcast_id,x_handle,asset_url)` uniqueness
> tech-debt still applies (insert-append until a scoped key/purge lands).

Work:
- Seed schema: reuse/extend `EmbeddedMediaSchema` (clips add a `title`; deep
  dives are url+description). Add `podcast.clips_highlights` / `podcast.deep_dives`
  prompt keys + declaredVars (`podcast_name`, `podcast_description`) + `ai_prompts`
  rows + debug fixtures.
- `SEED_SECTIONS` entries: `table:'podcast_embedded_media'`, scope `podcast`,
  `formatRows`/`buildWriteOps` stamping `podcast_id` + `asset_type`
  (`media`/`link`) + `show_on_podcast:true` + attribution. **Idempotency:** the
  `(podcast_id,x_handle,asset_url)` unique key was dropped (see tech-debt) — so
  inserts append; either re-add a scoped unique key or purge-by-creator before
  insert (decide; nomination embedded_media has the same open item).
- Adapters + `PODCAST_SECTIONS` membership (reuse `MediaLinksReview`).

### 3b. `topics` section — `topics_questions` (podcast-level)
Mirrors nomination `topics_questions` but **podcast-scoped** (`speaker_x_handle`
NULL, `source='ai'`). Work: `podcast.topics_questions` prompt key + row +
fixture; `SEED_SECTIONS` entry writing `topics` with `podcast_id` and NULL
`speaker_x_handle`; reuse `TopicsReview` + `TopicItemSchema`. **Watch the
`section_id` collision:** `topics_questions` exists on BOTH surfaces and
`SEED_SECTIONS` is keyed by bare id — use a distinct key (e.g.
`podcast_topics_questions`) or resolve the registry-collapse tech-debt first.

### 3c. `page_config`-backed sections — `similar_podcasts`, `featured_episode`
These edit the shared `pageConfigDraft` (§2), not a table row.
- **similar_podcasts:** seed schema `{ similar_pods: {slug,name,reason}[] }`;
  generation suggests shows; review = `SimilarPodsReview`; on save, write
  `pageConfigDraft.similar_pods` (map `reason`→`description`).
- **featured_episode (a.k.a. episode_breakdown / spotlight):** the richest —
  needs the **episode picker `SetupComponent`** (`EpisodeBreakdownSetup`) that
  supplies `episodeGuid` + `episodeSnapshot` + `transcript` (hydrated into the
  prompt). Output `spotlight_data {insights[],unansweredQuestions[]}` →
  `pageConfigDraft.spotlight_data`, plus `featured_episode_guids` +
  `featured_episode_snapshot`. This is the one section requiring **`sectionInputs`
  / `SetupComponent` wiring** in the Seed flow (deferred from Phase 5 — see
  tech-debt) and **transcript hydration** server-side.

### 3d. Layout card — `PodcastPageLayoutCard`
Mirror nomination's `PageLayoutCard`: a top-of-accordion card editing
`pageConfigDraft` — section visibility + reorder, hero stat toggles,
`hero_sections` order, `activity_feed_speed`, pledge/boost, page_variant, and the
new **hide-page** toggle. Build a podcast variant (the nomination one is bound to
`NOMINATION_SECTION_MANIFEST`; podcast needs its own manifest from `SECTION_IDS`
+ labels, e.g. a `lib/podcast/sections.ts`).

---

## 4. Multiple hosts (D2)

Replace the single-host `host_and_socials` with a **hosts list + socials**:

- **Review UI:** an ordered hosts list (`RowListEditor`-style), each row
  `{ name, x_handle? }`, reorderable, add/remove/soft-delete; the socials list
  stays as today.
- **Seed schema:** `{ hosts: {name, x_handle?}[], social_links: {name,url}[] }`
  (was `{host, host_x_handle?, social_links}`). Generation returns all known
  hosts.
- **Write (split across two homes):**
  - host #1 → `podcasts.host` (name) + `podcasts.host_x_handle` (normalized) —
    the hero's primary host.
  - hosts #2..N → `pageConfigDraft.additional_hosts` `[{name, handle}]`.
  - `social_links` → `podcasts.social_links` (unchanged).
  So this section writes **both** a `podcasts` column UPDATE **and** a
  `page_config` slice — it participates in the shared `pageConfigDraft` like the
  §3c sections, plus its own `podcasts` UPDATE.
- **Hero rendering:** unchanged — it already reads `host` + `host_x_handle` +
  `additional_hosts`. Confirm the hero lists additional hosts (it renders them
  today); if not, a small hero change to show N hosts.
- **Migration:** none (uses existing columns + `page_config.additional_hosts`).

---

## 5. Modal wiring (both surfaces already mount; extend behavior)

- `PODCAST_SECTIONS` grows from 3 → ~9 (description, categories, hosts&socials,
  similar_podcasts, featured_episode, clips_highlights, deep_dives,
  topics_questions) + the Layout card (not a content section).
- **`useManageDrafts` (podcast branch):** add a shared `pageConfigDraft` for
  podcast (today it skips page_config for podcast). Page-config-backed sections
  read/write the draft; the Layout card writes it; one `page_config` save op.
  Re-enable the (now podcast-shaped) Page-Layout card in `ManageModal` for
  `isPodcast`.
- **`SeedingModal` (podcast):** already surface-aware; new sections appear
  automatically once in `PODCAST_SECTIONS`. The featured-episode `SetupComponent`
  needs the Configure-step setup slot (already supported via
  `ai.SetupComponent`/`validateSetup`).
- **Flag, don't delete (D1):** once Manage covers a capability, mark the legacy
  surface (`EditPageLayoutModal` / `SeedPageModal` / `PodcastEmbeddedMediaManager` /
  `SetHostsPodcastModal`) `@deprecated` with a pointer to the new modal and add a
  `docs/tech-debt.md` removal entry — but **keep it mounted and working**. Actual
  deletion (incl. the already-dead `registry/podcast/*` legacy files +
  `ManualEditModal` / `AdminManageTrigger`) is a separate cleanup pass after the
  new path is proven in prod.

---

## 6. Phasing

1. **Hosts → N** (§4): smallest, high-value, no new write target except the
   shared page_config draft groundwork. *(Also satisfies the user's explicit ask #1.)*
2. **`podcasts.page_config` write path** (§2): schema + policy + save entry +
   `hidden`. Unblocks everything page-config-backed.
3. **Embedded-media + topics sections** (§3a/3b): own tables, policies exist.
4. **Layout card** (§3d) + **similar_podcasts** (§3c).
5. **Featured/spotlight episode** (§3c): last — needs episode-picker setup +
   transcript hydration.
6. **Retire legacy** surfaces per capability (D1).

Ship to testnet after each phase; prod after sign-off.

---

## 7. Definition of done

- Every podcast-page editable (content + layout + N hosts + hide-page) is
  reachable from the podcast page's **Seed Content** and **Manage Content**
  modals; nothing requires the legacy modals.
- Each content section: generates (debug + real), reviews/edits, batch-saves;
  Copy-prompt / Paste-from-LLM per section.
- `page_config` edits across sections + the Layout card never clobber each other
  (one shared draft, one save op).
- `npx tsc --noEmit`, `cd ops-runner && npm run typecheck && npm test`, touched
  app jest, `next lint`, and `MIGRATION_BASE=dLogos npm run migrations:check-order`
  all green. TDD throughout.
- `docs/features/seeding/architecture.md` + `admin-ops-modal.md` updated; resolved
  tech-debt items checked off; legacy files deleted as their last importer goes.

---

## 8. Open decisions to confirm

- **D1** consolidation depth (full vs content-only vs +page_config).
- **D2** hosts model (unified array vs split vs new table).
- **Embedded-media idempotency:** re-add the dropped unique key, or
  purge-before-insert scoped to the seeder? (Shared with nomination tech-debt.)
- **`section_id` collision** for `topics_questions` (podcast vs nomination):
  distinct key now, or resolve the registry-collapse debt first.
- **Hide-page** for podcasts: add `page_config.hidden` + SSR `notFound` for
  non-admins (parity with nomination), yes/no.
