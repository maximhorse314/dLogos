# Architecture — Admin-Ops Modal Framework

Reusable primitives + capability-slot registry + operation modes for admin "manage"
surfaces. Powers two modes: **SeedingModal** (AI generate → review → save) and
**ManageModal** (load → edit → save, Phase D; also rendered inside the Admin Hub).
Designed to absorb all admin operations as additional capability slots are added.
(The legacy `ManualEditModal`, `AdminManageTrigger` and `AdminFullScreenShell` were
removed 2026-10-01.)

## Design pillars

- **Headless generic primitives.** `FullScreenModal` and `SectionCard` are pure
  behavior primitives (no domain knowledge) that operation modes compose freely.
- **Capability-slot `ManageSection` registry.** A section declares what it can
  do (`ai`, `job`, `manage`, `save`, `review`) as typed slots. Consumers gate on slot
  presence — no boolean flags, no `!`-assertions. Registries (`NOMINATION_SECTIONS`,
  `PODCAST_SECTIONS`, `SPEAKER_SECTIONS`) are heterogeneous arrays of row-erased
  `ManageSection`.
- **One generic `useBatchJobs` primitive under thin per-op wrappers.** All
  fan-out async work goes through `useBatchJobs` (one `useMutation` + local
  reducer for per-item status); seeding wraps it in `useSeedRunner`; the next
  admin op writes its own thin wrapper the same way.
- **Common envelope.** Every async task throws `SeedError(message, detail)` so
  the batch runner surfaces a user-facing toast + copyable detail without
  knowing the transport.

## Module layout

```
components/admin/
  ui/
    primitives/         ← generic UI primitives (no domain knowledge)
      FullScreenModal.tsx
      SectionCard.tsx
      SectionCard.Review.tsx
      SectionCard.PromptEditor.tsx
    shared/             ← shared review-card atoms (domain-aware)
  sections/             ← per-section registry + sectionAdapters
  seeding/              ← SeedingModal composition (configure → generate → review)
  manage/
    ManageModal/        ← ManageModal (Phase D: load → edit → save)
lib/nomination/
  sections.ts           ← canonical section-identity manifest (Phase D)
```

## Core components & files

**Generic primitives (`ui/primitives/`)**
- `FullScreenModal.tsx` — headless controlled stepper. Generalizes `AdminFullScreenShell`:
  step-progress pills render when `steps.length > 1`; single-step shows title only;
  footer = current step's `FooterDescriptor` or render-fn. `StepNav` / `FooterDescriptor`
  types live here.
- `SectionCard.tsx` — headless accordion-card core. Beyond `StickyAccordionItem` it
  adds a body `subtitle` slot. Affordances Phases C/D will add to the core:
  editable title/subtitle, empty-state, status/poll indicator. (Copy-error already
  exists, on the `.Review` variant — not the core.) Two thin variant wrappers:
  - `SectionCard.Review.tsx` — review-step card: error pill, copy-error button,
    post-as-admin toggle.
  - `SectionCard.PromptEditor.tsx` — configure-step card: checkbox + edit-prompt button.

**Section registry**
- `components/admin/manage/types.ts` — `ManageSection`, capability types
  (`AiCapability`, `ManageCapability`, `SaveCapability`, `ReviewCapability`),
  domain types (`GenerateStatus`, `ApplyStatus`, `SectionRuntimeState`), and
  helper factories (`defineSection`, `addOne`). `SaveCapability` is only
  `{ attributable, orderField? }`: the writes are built server-side by
  `SEED_SECTIONS[id].buildWriteOps`.
- `components/admin/sections/registry/nomination/` — `NOMINATION_SECTIONS` array.
- `components/admin/sections/registry/podcast/` — `PODCAST_SECTIONS` array.
- `components/admin/sections/registry/speaker/` — `SPEAKER_SECTIONS` array.
- `components/admin/sections/sectionAdapters.ts` — result↔rows adapters.
- `components/admin/ui/shared/` — shared review-card atoms; `components/admin/manage/fields/`,
  `setups/` — shared field/setup atoms used by section review + setup components.
  - `SectionEditorCard.tsx` — **single section-card renderer for both Manage and Review.** Wraps
    `SectionCard` + `SectionCard.Review` with the section label, error pill, copy-error, and
    post-as-admin toggle in one place; no duplicate card JSX in `ManageModal` or `ReviewStep`.
  - `RowListEditor.tsx` — review-step row editor. Splits the displayed row set into **three groups
    by marker**: rows with an `id` → existing solid cards (the **only paginated group**); rows with
    a `_tempId` and no `id` → gold dashed **"AI drafted"** (fed today by the seed wizard's bulk
    Generate; per-section generation §D will land here too); markerless rows (no `id`, no
    `_tempId`) → blue dashed **"New (unsaved)"**. The editor's internal Add button emits a
    **markerless** row (no `_tempId`). Soft-deletes rows with a `_deleted` overlay + Restore.

**Operation modes**
- `components/admin/seeding/` — AI seeding mode: three-step flow
  (configure → generate → review/save). Key files: `SeedingModal.tsx` (shell
  wiring), `useSeedingFlow.ts` (state machine), `steps/`, `seedClient.ts`,
  `promptVars.ts` (+ `sections/sectionAdapters.ts`).
- `components/admin/manage/ManageModal/ManageModal.tsx` — Phase D manage mode:
  single-step `FullScreenModal`; body is `AccordionPrimitive.Root type="multiple"`.
  Loads existing rows via each section's `manage.loadRows` on open (fresh on every
  open — no stale-config bug). Five content cards (Tier-1 sections) + one
  Page-Layout card. Saves via `submitManageSaveAction` + polling (`manageJobStatusesAction`).

**Data layer**
- `hooks/queries/useBatchJobs.ts` — generic primitive: runs N labelled async
  tasks concurrently, tracks per-`(op, item)` status in a local reducer, returns
  `BatchOutcome[]`. Transport-agnostic.
- `hooks/queries/useSeedRunner.ts` — seeding wrapper over `useBatchJobs`:
  builds generate tasks via `seedClient` (submit → poll) and composes
  `{ generate, apply }` UI status per section. (Save path moved to `useSectionSaves`
  in Phase C.)
- `hooks/queries/useSectionSaves.ts` — batched save layer (Phase C): submits one
  admin-write job per dirty section, then polls all in-flight job IDs in a single
  `GET ?jobIds=` request per tick (1 request/tick regardless of N sections).
- `hooks/queries/useAdminPrompts.ts` — TanStack Query for reading/updating the
  active `ai_prompts` row; used by the prompt editor in `ConfigureStep`.

**Phase D — ManageModal internals**

- **Section manifest** — `lib/nomination/sections.ts`: one ordered array of
  `NominationSectionManifestEntry` (id, label, defaultVisible, order, pinned?,
  hiddenFromLayout?, defaultTitle?, defaultSubtitle?, manageSectionId?). The single
  canonical source for section identity. `lib/nomination/defaults.ts`
  (`DEFAULT_NOMINATION_SECTIONS`, `defaultVisibilityFor`) and
  `components/nomination/EditNominationLayoutModal` (`SECTION_LABELS`) are now thin
  derivations of this manifest — import direction flipped. The `manageSectionId` field
  bridges page_config ids (persisted legacy aliases, e.g. `context`) to registry/content
  ids (forward-canonical, e.g. `why_this_matters`). Full rename deferred — see
  tech-debt.md: "page_config↔content key-rename migration."
- **Page-Layout card** — `components/admin/manage/ManageModal/PageLayoutCard.tsx`:
  top of accordion (collapsed by default). Covers: hide-page toggle, per-section
  visibility + reorder, `activity_feed_speed`. All fields write into the same
  `pageConfigDraft` as the content-section title/subtitle overrides — one object,
  one save job.
- **`page_config.hidden` flag** — new top-level boolean on `NominationPageConfig`
  (`PageConfigSchema`, `schemas/admin-ops/podcastNominationMetadata.ts`). When `true`: the page's
  gate (`services/nominations`, `hidden.ts`) makes it a real 404; an admin or the show's manager
  opens it through the preview in `not-found.tsx`. Default: `false`/absent (no behavioral
  change for existing rows).
- **Editable section titles** — `components/admin/manage/ManageModal/EditableHeading.tsx`:
  inline-editable heading that writes into `pageConfigDraft.sections[id].title` /
  `subtitle` overrides. The manifest `defaultTitle`/`defaultSubtitle` are the
  placeholders; overrides are flushed with the same page_config save job.
- **Unified save** — `services/seeding/jobs.ts::submitManageSave`, called by `submitManageSaveAction` (`app/_shared/admin/seedingActions.ts`; the route `/api/v2/admin/manage` was retired 2026-10-15):
  - hub access; accepts either a `SectionSaveInput` (content-section
    `OpsQueue` → ops-runner write job) or `PageConfigSaveInput` (page_config JSON →
    `podcast_nomination_metadata.page_config` upsert via ops-runner). Returns `{jobId}`
    or `{noop}`. Shared save service: `services/seeding/saves.ts`.
  - `GET ?jobIds=…`: batch job-status poll; same `useSectionSaves` client as
    SeedingModal. The seed route (`/admin/seed`) is now **generate-only**.
- **`seedClient` + `useSectionSaves` parameterised on endpoint** — both now accept a
  base URL param (since 2026-10-15 a Server Action, no URL), so SeedingModal's ReviewStep and
  ManageModal share one client + polling hook without duplication.
- **ops-runner `page_config` write policy** — `ops-runner/src/services/writes/policy.ts`
  `podcast_nomination_metadata` entry extended to allow the `page_config` column
  (upsert the single `(podcast_id, x_handle)` row); validated against
  `PageConfigSchema` from `schemas/admin-ops/podcastNominationMetadata.ts` (imported by
  ops-runner through `@/schemas/admin-ops`).

**Optimistic editing primitives (Phase C — reused by Phase D)**
- `utils/admin/saveTargets/opsQueue.ts` — `deriveOpsQueue(originals, rows, opts)`:
  diffs original vs edited row array and returns a per-section `OpsQueue`
  (inserts / updates / deletes). Drives both `useSectionSaves` (seeding) and will
  drive the Phase D manage modal's save path.
- `components/admin/ui/shared/RowListEditor.tsx` — review-step list editor: marks
  rows `_deleted` with a soft-delete overlay + Restore button; new rows carry
  `_tempId`. Used in section review components; reusable by Phase D manage sections.

## Trade-offs / strengths / weaknesses

**Strengths**
- Shell and registry are shared; each new section is just a `defineSection` call
  — no changes to the modal itself.
- Capability slots enforce type safety at section-declaration time (a section
  with an `ai` slot is guaranteed a `promptKey`; one without can't reference it).
- `useBatchJobs` is transport-agnostic — works for submit→poll, plain POST, or
  DELETE; each op writes its own 15-line wrapper.

**Weaknesses / trade-offs**
- Review components and section registries are not yet abstracted — a second
  modal consumer will need to extract what's currently seeding-specific.
- `useBatchJobs` concurrency is unbounded (all tasks fan out). Acceptable at
  current N; must be capped before a large-N op reuses it (see tech-debt).
- `window.location.reload()` on save-close is intentional coupling: the modal
  has no callback into the page (decouples the two surfaces cleanly); page
  reload picks up new seeded content.
- Reducer state is per-mount; draft/generation results are lost if the modal
  unmounts mid-flow (no `localStorage` persistence — see tech-debt).

## Extension recipe — add an admin op

1. **Register capability slots.** Add a `defineSection` entry (or new entries)
   to the relevant registry (`registry/nomination/` or `registry/podcast/`).
   Declare only the slots the op needs — `ai` for AI generation, `manage` for
   loading existing rows.
2. **Pick an operation mode.** Use `SeedingModal` for AI generate → review →
   save. Use `ManageModal` for load-existing → edit → save. A new mode
   follows the same pattern: mount `FullScreenModal`, call the data layer.
3. **Wire the data layer.**
   - Batch/long-running op → write a thin `useBatchJobs` wrapper (like
     `useSeedRunner`): declare tasks, map status, expose a clean surface.
   - Simple single op → plain `useMutation` with a key under `['admin', …]`.
   - Keys go in `lib/queryKeys.ts`.
4. **Not abstracted yet:** review components and shell wiring have seeding-specific
   idioms. Until a second consumer lands, extract shared logic at that point
   rather than speculating.

## Podcast surface (page_config & manage-only sections)

The podcast surface reuses the same registry/primitives with three additions
(detail in [seeding.md](../seeding/architecture.md) → "Surfaces"):

- **`SeedSection.scope` (`'podcast' | 'nomination'`)** routes a section's writes;
  podcast sections need no nominee `x_handle`. (`AiCapability.promptKey` is still
  required — the `ai` slot guarantee holds; it is **`SeedSection.promptKey`** that
  is now optional, for manage-only sections.)
- **Manage-only sections** — a section may omit the `ai` slot (e.g. the podcast
  `page_layout` card). The Seed flow filters to `ai` sections
  (`useSeedingFlow`); the Manage modal shows all `manage.loadRows` sections. Its
  `SeedSection` has no `promptKey`; the generate route rejects it.
- **Background-job sections** (`job` slot, `JobCapability`) — a section the Seed
  flow starts but doesn't draft, because its content is made elsewhere over
  minutes (the podcast `featured_episode`: the episode worker's breakdown).
  Configure renders `job.SetupComponent`; Generate calls `job.start` once beside
  the prompt sections; Generate and Review show `job.startedMessage` as a neutral
  line (`JobRunRow`) — never polled, nothing to review. A job-only run closes with
  "Started — nothing to review" and reloads the page. Review components also get
  the page `context` (e.g. `podcast_id`) as a prop.
- **The `merge` write action + page_config bundling** — `page_config` is one JSONB
  column written by several sections (additional hosts, similar pods, the layout
  card, planned featured episode), so each `writesPageConfig` section's
  `buildWriteOps` emits `{ table:'podcasts', action:'merge', patch, match:{id} }`.
  On save, the client (`useSectionSaves`) **bundles every `writesPageConfig` section
  into ONE `admin-write` job** (`runPageConfigBundleSaveJob`, section_id
  `__page_config_bundle`); the worker runs a job's ops sequentially, so the
  `merge`'s read-modify-write (`page_config = {…current, …patch}` in
  `writes/execute.ts`) can't race — **no atomic-merge RPC** (the
  `merge_podcast_page_config` RPC was removed). The single bundle jobId is recorded
  against every bundled section so each card shows the shared outcome. page_config
  **array** keys still use the single-item-wrapper pattern (`items[0]` holds the
  full array). WriteOp `merge` variant mirrored in `services/opsRunner/client.ts`
  (app) + `ops-runner/.../validate.ts` (worker). Deeper page_config cleanup (promote
  flags to columns, one canonical schema) is tracked in `docs/tech-debt.md`.
- **Shared `PageLayoutEditor` primitive** —
  `components/admin/ui/shared/PageLayoutEditor.tsx` is the one layout editor (hide-
  page toggle + drag-reorder + per-section visibility + slots) used by BOTH the
  nomination `PageLayoutCard` (pinned hero widgets + carousel speed in its
  `pinnedSlot`; reset buttons) and the podcast `PodcastLayoutReview` (hero stats +
  activity speed + pledge/boost in its `extraSlot`), so the two read and behave
  identically. Surface-specific order/merge semantics stay in each surface's pure
  helpers (`pageLayout.ts` / `lib/podcast/sections.ts`).
- **Shared `PageLayoutCard` component** —
  `components/admin/ui/shared/PageLayoutCard.tsx` is the ONE surface-parameterized
  card wrapper used by BOTH surfaces. It composes `PageLayoutEditor` with
  `editableHeadings` always on and exposes two content slots: `pinnedSlot` (rendered
  above the reorderable list — nomination's pinned hero rows + custom_title; podcast's
  hero stats) and `extraSlot` (below the list — podcast's pledge/boost funding
  toggles). Per-surface `on*` adapters wire the callbacks; the card itself is pure
  renderer with no storage logic.
- **Per-row pencil title/subtitle editing** — `PageLayoutEditor` reveals an inline
  pencil button per draggable row (only when `editableHeadings` is on). Clicking the
  pencil expands a two-field (title + subtitle) editable area beneath that row;
  clicking it again collapses it. Optional `titlePlaceholderOf`/`subtitlePlaceholderOf`
  props provide the row's hardcoded default as placeholder text. Callbacks:
  `onTitleChange(id, value | null)` / `onSubtitleChange(id, value | null)`.
  - **Nomination surface** — `setSectionTitle`/`setSectionSubtitle` write into
    `pageConfigDraft.sections[page_config_id]` and are flushed with the same page_config
    save job. No bridge through a separate modal state.
  - **Podcast surface** — title/subtitle edits flow into `PodcastLayoutReview`'s draft
    and are bundled with the rest of the page_config merge job.
- **`page_config.sections[].{title,subtitle}` storage** — both surfaces store admin-
  authored heading overrides in the section array entries inside the `page_config` JSONB
  column. Each section row in the array may carry a `title` and/or `subtitle` string
  (null = not overridden; the live page falls back to the hardcoded default).
- **Live podcast page consuming overrides (`V3PodcastPage`)** — `V3PodcastPage.tsx`
  reads `page_config` from the podcast SSR props and threads per-section overrides into
  all 7 V3 section components via two override-only helpers in `lib/podcast/sections.ts`
  (`podcastSectionTitleOverride` / `podcastSectionSubtitleOverride`). Each section
  component continues to own its hardcoded default heading; the helper returns `undefined`
  when no override is stored (section falls back to its default). The nomination page
  uses `EditableHeading`'s `override` prop in the same pattern.
- **`resetPodcastSectionOrder` override-preservation fix** — the podcast layout card's
  reset-order action (`resetPodcastSectionOrder` in `lib/podcast/sections.ts`) was fixed
  to preserve each row's existing `title`/`subtitle` overrides when rebuilding the ordered
  section array, so a reorder reset doesn't accidentally clear admin-authored headings.
- **Grounded similar-podcasts** — `podcast.similar_podcasts` declares a
  `candidate_podcasts` var hydrated from real dLogos shows
  (`services/seeding/candidates.ts` `candidatePodcasts`, category-matched + popularity-ranked, ≥10);
  the prompt instructs the model to pick ONLY from that list and return each slug
  verbatim, so results link to real pages. The client copy-prompt flow fetches the
  same block via `podcastCandidatesAction`.

## Speaker surface (profiles.page_config, no page-hide)

The speaker surface reuses the same `merge`/bundling/`PageLayoutCard` mechanism the
podcast surface uses above, with two differences (full detail in
[seeding.md](../seeding/architecture.md) → "Surfaces"):

- **Manifest is `lib/profile/sections.ts`**, not `lib/podcast/sections.ts` — 6
  entries (topics/nominations/media/dive-deeper/activity/fans; `hero` is pinned,
  not in the manifest, matching how podcast/nomination hero isn't a reorderable
  section either).
- **No page-hide toggle.** `SpeakerLayoutReview.tsx` renders `PageLayoutCard`
  without `hidden`/`onHiddenChange` — both props were made **optional** on
  `PageLayoutEditor`/`PageLayoutCard` (backward compatible; podcast/nomination
  still pass both) so a surface can omit the toggle entirely instead of rendering
  a dead switch. Reason: the speaker page is ISR (`getStaticProps`), which can't
  SSR-bypass a hide-for-visitors check for admins the way podcast/nomination's SSR
  pages do. See `docs/tech-debt.md`.
- **Live rendering** — `KOLProfileView.tsx` applies `profile.page_config.sections`
  via `buildSpeakerLayoutRows` + CSS flex `order` (the 6 regions are direct
  `<main>` children, each an independently-conditional `<section>`, not a single
  `.map()` over a switch like the nomination page) rather than restructuring the
  render into a data-driven list. Visibility is fully wired; per-section title/
  subtitle overrides are stored (editable in the Manage modal) but not yet
  rendered on the live page — tracked in `docs/tech-debt.md`.

## North-star: universal admin-ops modal

Absorb every admin action — content seeding + manual edit across
podcast / nomination / speaker pages, and non-content ops: bulk voter add, set
hosts, social feed, share templates, delete comments, edit updates — each as a
section in the registry, backed by ops-runner `POST /admin/write` +
`POST /ai/generate`. Direction only; no timeline.

## Save-correctness invariants (2026-06-28)

Lessons from a batch of silent-save bugs — keep these invariants when touching the save path:

- **A draft row with no `id` is a NEW row → insert.** `deriveOpsQueue` classifies by `id`
  presence only — it does NOT require a `_tempId`. The three display groups in `RowListEditor`
  (existing / AI-drafted / new-unsaved) are **purely cosmetic**; grouping has no effect on save
  classification. Rows added by a review component's own "Add" (which don't always stamp a
  `_tempId`) were previously silently dropped; they are now correctly treated as inserts.
- **Soft-deleted rows must be stripped before persisting on legacy save paths.** `RowListEditor`
  marks deletions with a `_deleted` flag rather than removing them. Legacy save handlers
  (nomination `seedNomination/reviews/*` components) must call `stripDeletedRows` before
  building their payload; this is now enforced via `utils/admin/stripDeletedRows.ts`.
- **Single-item sections upsert on their conflict key, not update-by-id.** `why_this_matters` loads
  one row with no `id`; `useManageDrafts.deriveSectionQueue` emits the changed row and its
  `buildWriteOps` upserts on `(podcast_id,x_handle)`. Its `sources` (a real jsonb column —
  migration `20260414150000`, not "no column yet") and the page heading `custom_title` persist
  through the same `podcast_nomination_metadata` upsert; `custom_title` rides the `page_config`
  save entry (send only the changed fields). Worker policy: `actions:[upsert,update]`,
  `updatableColumns` includes `why_this_matters,sources,custom_title,page_config`.
- **"Saved" means saved.** The footer reads `succeeded` (all sections terminal AND no
  failure/poll-error), never `allDone` (which counts failures). `failedCount`/`pollError` surface
  honestly.
- **The status poll can give up.** `fetchJobStatuses` throws on non-ok (was swallowed → infinite
  "Saving…"); after `MAX_POLL_FAILURES` consecutive failures it sets `pollError` and stops. The
  server-side ops-runner client (`services/opsRunner/client.ts`) has a 20s fetch timeout so a hung
  worker can't run the Next function to a platform `FUNCTION_INVOCATION_FAILED`.
- **Dirty-aware Save.** `useManageDrafts.dirty` gates the button; a local `submitting` latch in
  ManageModal disables it synchronously on click (before `saves.isSaving` flips) to block double-submit.
- **Per-section zod validation — never drop, always surface.** Each section's `review.rowSchema`
  (reusing the seed item-schema in `schemas/seeding/*`) is the single source for "valid row". It drives
  BOTH the inline review UI and the save gate, in BOTH flows:
  - Inline: `RowListEditor` validates each row (`utils/admin/validateRows.getRowErrors`, stripping
    id/_tempId/_deleted markers) and provides a `FieldErrorContext`; a `LabeledField`/`UrlField` with a
    matching `name` turns destructive + renders the message; the row gets a destructive ring. Single-item
    reviews (WhyThisMattersReview) validate with explicit `error` props instead of the context.
  - Gate: `findInvalidSections` runs over the **dirty/target** sections only (untouched pre-existing
    invalid data never blocks an unrelated save) in `useManageDrafts.getInvalidSections` and
    `useSeedingFlow.runAllApply`; on failure it blocks the submit, sonner-toasts, and expands the
    offending sections. Invalid rows are NEVER silently dropped at the write layer.

## Feedback & improvements

Cross-referenced with [tech-debt.md](../../tech-debt.md):

- **Declarative polling model deferred.** `useBatchJobs` drives a batch-gated
  flow imperatively (submit → await all → proceed); a `refetchInterval` /
  `useQueries` model would be cleaner declaratively but harder to gate on batch
  completion. Deferred — current pattern is intentional.
- **`useBatchJobs` concurrency cap.** Fan-out is unbounded. Add a cap before any
  large-N op reuses it (tech-debt: open).
- **Cross-mount draft/generation persistence.** Reducer state is per-mount; no
  `localStorage initialData` (tech-debt: open).
- **`runBatch` `useCallback` dep is `[mutation]`.** `mutation` is a new ref each
  render. Harden to `[mutation.mutateAsync]` if a caller ever effect-depends on
  `runBatch` (tech-debt: Minor).
- **Phase D follow-ups** (tech-debt.md → "Admin Manage Modal — Phase D follow-ups"):
  - **Remove superseded code** — `EditNominationLayoutModal` (`@deprecated`) once
    ManageModal is proven in production. (`ManualEditModal`, `AdminFullScreenShell`,
    `StickyAccordionItem` are gone.)
  - **Fold Tier-2/Tier-3 nomination sections** into ManageModal as editor cards.
  - **page_config↔content key-rename migration** — `manageSectionId` is the
    forward-canonical id; `id` in the manifest is the persisted alias. Unification
    requires a data migration (backfill stored JSON); the manifest is the single
    swap point.
  - **Inline-editor decoupling** — audit + remove the nomination page's inline
    per-section title/subtitle pencils once the modal is the proven edit path.

## Diagram

```mermaid
flowchart TD
  Trigger["AdminEditButton pencil\n· Admin Hub"]
  Primitives["ui/primitives/\nFullScreenModal · SectionCard\n(.Review · .PromptEditor)"]
  Registry["ManageSection registry\nregistry/nomination + podcast\ntypes.ts"]
  Manifest["lib/nomination/sections.ts\ncanonical section manifest\n(ids · labels · defaults)"]

  Trigger --> SeedingModal
  Trigger --> ManageModal

  subgraph SeedingModal["SeedingModal (AI generate → review → save)"]
    FM[FullScreenModal<br/>headless stepper]
    SC[SectionCard variants<br/>SectionCard.Review / .PromptEditor]
    Flow[useSeedingFlow.ts]
    Runner[useSeedRunner.ts<br/>generate path]
    SectionSaves[useSectionSaves.ts<br/>batched save + shared poll]
    BatchJobs[useBatchJobs.ts]
    SeedClient["seedClient.ts\nsubmitGenerate / pollJob\n(endpoint-parameterised)"]
    OpsQueue[deriveOpsQueue<br/>opsQueue.ts]
    RLE[RowListEditor<br/>soft-delete + Restore]
    FM --> Flow --> Runner --> BatchJobs
    Flow --> SectionSaves
    SectionSaves --> OpsQueue
    Runner --> SeedClient
    SC --> Flow
    SC --> RLE
  end

  subgraph ManageModal["ManageModal — Phase D (load → edit → save)"]
    MFM[FullScreenModal<br/>single-step]
    PLC["PageLayoutCard (shared)\npinnedSlot · extraSlot\nper-row pencil title/subtitle"]
    PLE["PageLayoutEditor\neditableHeadings · drag-reorder"]
    CC["5 content cards\n(SectionCard + review.Component)"]
    MSaves["useSectionSaves.ts\n(shared, endpoint=/admin/manage)"]
    MCQ[deriveOpsQueue<br/>content rows]
    PCDraft["pageConfigDraft\nsections[].title/subtitle\n+ layout + hidden"]
    MFM --> PLC --> PLE
    MFM --> CC
    CC --> MCQ --> MSaves
    PLC --> PCDraft --> MSaves
  end

  SeedingModal --> Primitives
  SeedingModal --> Registry
  ManageModal --> Primitives
  ManageModal --> Registry
  ManageModal --> Manifest

  SeedClient -->|generate| SeedAPI["submitGenerateAction\n(services/seeding)"]
  SeedClient -->|save + poll| ManageAPI["submitManageSaveAction\nmanageJobStatusesAction"]
  MSaves -->|POST save\nGET poll| ManageAPI
  ManageAPI -->|shared save service| OpsRunner[ops-runner\nPOST /admin/write]
  SeedAPI -->|POST /ai/generate| OpsRunner
```
