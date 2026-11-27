# Admin Manage Modal — Phase D Design

**Status:** Approved (brainstorming complete) — ready for implementation plan.
**Branch:** `feature/admin-manage-modal-phase-d` (stacked on Phase C, PR #1907).
**Supersedes:** `docs/superpowers/phase-d-handoff.md` (delete once this lands).
**Architecture doc to update on completion:** `docs/features/admin-ops/architecture.md`.

---

## 1. Goal

A single **Admin Manage modal** for the nomination page: one full-screen surface where
an admin edits each content section's rows (optimistic, batched save), renames section
titles/subtitles, and controls page layout (show/hide/reorder, activity speed, and a new
hide-the-whole-page toggle) — composing the Phase B primitives and the Phase C save units.

This is the "admin version of the nomination page," decoupling admin editing into one
modal instead of scattered inline affordances and legacy modals.

## 2. Scope (decided in brainstorming)

**In scope — editor cards for the 5 Tier-1 content sections** (registry-backed, row-CRUD
via the Phase C save path), each with full row editing + editable title/subtitle:

| Manage modal card | page_config id | registry/manage id | prompt key | table |
|---|---|---|---|---|
| The Case for This Conversation | `context` | `why_this_matters` | `nomination.why_this_matters` | `podcast_nomination_metadata.why_this_matters` |
| What People Are Saying | `voices` | `embedded_media` | `nomination.embedded_media` | `podcast_embedded_media` |
| Shape What Gets Discussed | `shape` | `topics_questions` | `nomination.topics_questions` | `topics` |
| Key Catalysts | `catalysts` | `catalysts` | `nomination.catalysts` | `nomination_catalysts` |
| Updates | `updates` | `updates` | `nomination.updates` | `nomination_updates` |

**In scope — one Page-Layout card** (top of accordion, collapsed by default): show/hide +
reorder of all 16 sections, `activity_feed_speed`, and a new top-level **hide-page** toggle.
Replaces (deprecates, see §8) `EditNominationLayoutModal` and fixes its stale-config bug.

**In scope — entry point, the unified `/admin/manage` save API, and the section manifest.**

**Out of scope (deferred, logged as tech-debt):**
- **Tier-2 fold-in** (`sponsor`, `hero_speaker_overlay`/hosts, `supporters`, `featured_videos`,
  `deep_dive`, `share`). They keep their existing modals / inline / user-generated curation and
  appear only in the Page-Layout card (visibility/reorder/title). A future phase folds them in.
- **Tier-3 derived/layout-only** sections (`topics_carousel`, `stats`, `activity_chiron`,
  `related`): Page-Layout only for now (no row data) — but eventually get whatever config/title
  editing makes sense in the modal too. Deferred with Tier-2 (see §10 / tech-debt).
- **page_config↔content key-rename data migration** (see §4, debt (b)).
- **Removal** of superseded code and the page's inline admin editors — Phase D is purely
  **additive**; superseded code is `@deprecated` + tech-debt only (§8).

## 3. Architecture overview

```mermaid
flowchart TD
  Pencil["Admin pencil dropdown (AdminManageTrigger)"]
  Pencil -->|Manage page| MM["ManageModal (FullScreenModal, single-step)"]
  Pencil -->|Generate with AI| SM["SeedingModal (unchanged)"]

  subgraph MM["ManageModal accordion"]
    PL["Page-Layout card (top, collapsed)"]
    C1["5 content cards (SectionCard + review.Component)"]
  end

  MM -->|Save| SAVE{Save button}
  SAVE -->|"N content queues + page_config"| MANAGE["POST /api/v2/admin/manage"]
  MANAGE --> SVC["shared save service (attribution → buildWriteOps)"]
  SVC --> OPS["ops-runner save job(s)"]
  MM -->|poll| MANAGEGET["GET /api/v2/admin/manage?jobIds="]

  Manifest["lib/nomination/sections.ts (manifest)"] -.canonical ids/labels/defaults.-> MM
  Manifest -.derives.-> Defaults["DEFAULT_NOMINATION_SECTIONS, defaultVisibilityFor, SECTION_LABELS"]
```

Two write paths collapse into **one**: all modal saves (content rows **and** page_config) go
through `POST /api/v2/admin/manage` → shared save service → ops-runner job(s), polled via
`GET /api/v2/admin/manage?jobIds=`. The legacy `metadata` PUT remains only for the page's
existing inline editors (untouched).

## 4. Section manifest (identity consolidation)

**New canonical source:** `lib/nomination/sections.ts` — one ordered array, one entry per page
section, that the layout defaults, the modal, and the page all derive from.

```ts
export type NominationSectionManifestEntry = {
  id: NominationSectionId;        // canonical PERSISTED page_config key (legacy alias)
  label: string;                  // admin label (replaces SECTION_LABELS)
  defaultVisible: boolean;
  order: number;
  pinned?: boolean;               // non-reorderable: topics_carousel, stats, activity_chiron, hero_speaker_overlay
  hiddenFromLayout?: boolean;     // 'saying'
  defaultTitle?: string;          // canonical default heading (lifted from section components)
  defaultSubtitle?: string;       // canonical default subheading
  manageSectionId?: string;       // → registry content section; FORWARD-CANONICAL content id
};
```

- **Owns the canonical types/values:** `NominationSectionId`, `NominationPageSection`,
  `NominationPageConfig`, defaults, labels, default titles/subtitles.
- `lib/nomination/defaults.ts` (`DEFAULT_NOMINATION_SECTIONS`, `defaultVisibilityFor`) and
  `EditNominationLayoutModal` (`SECTION_LABELS`, the type re-exports) become **thin derivations
  / re-exports** of the manifest — flipping the current import direction (defaults.ts currently
  imports types from the modal). The deprecated modal keeps compiling unchanged.
- The modal maps `manageSectionId` → `NOMINATION_SECTIONS` registry entry for the 5 content cards.

**Tech-debt resolved now — debt (a): scattered identity.** Defaults, modal labels, registry
mapping, and hardcoded title strings now derive from one manifest. The ~12 section components
read `defaultTitle`/`defaultSubtitle` from the manifest as their fallback (mechanical change).

**Tech-debt deferred — debt (b): page_config id ≠ content/prompt id.**
- prompt key is already `nomination.<manageSectionId>`, so prompt↔manage are already unified.
- The only divergence is page_config id ↔ content id, for 3 of 5: `context`↔`why_this_matters`,
  `voices`↔`embedded_media`, `shape`↔`topics_questions` (`catalysts`/`updates` already match).
- page_config ids are **persisted** in every nomination's `page_config` JSON, so unifying them
  literally requires a data migration (backfill + back-compat read + enum/render-switch updates).
  Out of scope for a UI feature.
- **Forward path (documented in manifest + architecture doc + tech-debt):** `manageSectionId`
  is the canonical name; `id` is a persisted alias. Because everything routes through the
  manifest, the eventual unification is one migration: rewrite stored JSON, set
  `id === manageSectionId`, drop the alias field — no scattered edits.

## 5. ManageModal — shell + content cards

**File:** `components/admin/manage/ManageModal/ManageModal.tsx` (new), lazy-loaded `ssr:false`.

- **Shell:** one `FullScreenModal`, single-step (title only, no stepper). Title:
  *"Manage {nominee} page"*. Footer = the single Save bar (§7).
- **Body:** `AccordionPrimitive.Root type="multiple"`. **Page-Layout card first, collapsed by
  default** (§6); the 5 content cards below, **open by default**.
- **Content cards (manifest-driven):** for each manifest entry with a `manageSectionId`, resolve
  the registry section and render a `SectionCard` whose body is the section's `review.Component`.
  Same composition as `SeedingModal`'s `ReviewStep`, with one difference: **`originals` and
  `drafts` are seeded from `manage.loadRows`** (existing rows, with `id`) on open — not from
  generation output.
- **Reused verbatim:** `RowListEditor` soft-delete/restore + `_tempId` add semantics inside each
  `review.Component`; `s.review.addActions` → footer Add buttons; `s.save.attributable` → the
  "Post as @dlogosxyz" toggle; per-section status pills from `useSectionSaves.statusBySection`.
- **Per-card loading/error/empty:** port `ManualEditModal`'s solid per-section states (skeleton
  while `loadRows` runs, error pill + Retry, dashed empty-state) onto `SectionCard`.
- **Editable title/subtitle (new — activates SectionCard's inert slots):** each content card's
  header renders an inline-editable title (value = `page_config.sections[].title` override,
  placeholder = manifest `defaultTitle`) and an editable subtitle in the `subtitle` slot. These
  mutate the in-modal **page_config draft**, flushed in the same Save (§7) via `/admin/manage`,
  **not** a separate path. Extract a small reusable `EditableHeading` field (used by all cards).
- **State model:** one hook (`useManageDrafts`, or folded into the modal) modeled on
  `useSeedingFlow`: `{ bySection: {rows, loading, error}, drafts, originals, pageConfigDraft }`
  — section title/subtitle overrides live inside `pageConfigDraft` — so the content-save call is
  identical to C.

## 6. Page-Layout card

A single `SectionCard` (no registry entry, no row editing), **top of accordion, collapsed by
default**, titled *"Page layout"*. Absorbs `EditNominationLayoutModal`, fixes its bug, adds
hide-page.

1. **Hide-page toggle (top of card).** New top-level `page_config.hidden?: boolean` (default
   `false`/absent). When on:
   - `getServerSideProps` returns `notFound` (real 404) for **non-admins**.
   - **Admins** still get the page, rendered with a banner ("This page is hidden from the public
     — visitors see a 404") so they can find the toggle to undo it.
   - Wiring: add `hidden` to the shared `PageConfigSchema` (§7) + `NominationPageConfig`; SSR
     check + admin banner (admin detection already exists in this page's SSR).
2. **Per-section visibility + reorder.** All 16 manifest sections: visibility `Switch` + up/down
   chevrons. Reuse `EditNominationLayoutModal`'s pinned / hidden-from-layout / skip-hidden
   reorder logic, with `pinned` and `hiddenFromLayout` now sourced from the manifest.
3. **`activity_feed_speed`** number input under the activity-chiron row (unchanged behavior).

**Bug fix:** `EditNominationLayoutModal` reads `initialConfig` once into `useState` and never
re-syncs (stale on reopen). In D, the Page-Layout card initializes from the **freshly-loaded**
`page_config` each open (modal is lazily mounted/unmounted; metadata loads on open), so it
cannot go stale.

Section title/subtitle overrides (content cards, §5) and layout/visibility/order/speed/hidden
(this card) are **all fields of one `page_config` object** — two views onto one in-modal
`page_config` draft, flushed by one save op (§7).

## 7. Save orchestration + the `/admin/manage` API

**One Save button, one endpoint, one job mechanism.**

- **New route `pages/api/v2/admin/manage.ts`:**
  - `POST` — submit a save job to ops-runner: a **content-section queue** (row CRUD) **or** the
    **page_config** payload. Admin-auth; `{success,data,message,error}` envelope; returns `jobId`
    (or `noop`).
  - `GET ?jobIds=…` — batch job-status poll (what `useSectionSaves` polls).
- **No duplicated logic.** The save handling currently inside `/admin/seed` action=save
  (attribution → `buildWriteOps` → ops-runner job) is factored into a **shared save service**
  that `/admin/manage` calls. `/admin/seed` becomes **generate-only**; `/admin/manage` owns
  **save + poll** for **both** the manage modal and the seeding `ReviewStep` (the ReviewStep's
  save migrates onto `/admin/manage`).
- **Client:** parameterize `seedClient` (`submitSaveQueue`, `fetchJobStatuses`) and
  `useSectionSaves` on the endpoint (default `/admin/manage`), sharing one client.

**On Save, fire in parallel via `useSectionSaves.submit([...])`:**
1. **5 content sections:** `deriveOpsQueue(originals[id], drafts[id], {orderField})` per section
   → non-empty queues submitted as batched jobs.
2. **page_config (one section):** the merged page_config draft (section title/subtitle overrides
   + visibility/order + `activity_feed_speed` + `hidden`) submitted as a single-object payload.
   page_config is one JSON column on one `(podcast_id, x_handle)` row — it does **not** use
   `deriveOpsQueue`. Extend `useSectionSaves` (or add a sibling input variant) to carry a
   single-object payload routed through the same `/admin/manage` job + poll.

**Server pieces for page_config write:**
- Extend `ops-runner/src/services/writes/policy.ts` `podcast_nomination_metadata` policy
  (today `updatableColumns: ["why_this_matters"]`) to also allow `page_config`, upserting the
  single `(podcast_id, x_handle)` row.
- **Shared schema (DRY consolidation):** move the canonical `PageConfigSchema` (with new
  `hidden` + per-section `title`/`subtitle`) into the shared `schemas/admin-ops/` contract
  (zod-only, worker-reachable via `ops-runner/src/shared.ts`), so the Next `metadata` route
  **and** ops-runner validate page_config from one definition.

**Completion + failures:** Save resolves when `useSectionSaves.allDone` (covers content **and**
page_config). Content failures surface as section pills; a page_config failure surfaces on the
Page-Layout card / footer. No silent failures; a failure in one section never discards others
(`Promise.allSettled`, already in `useSectionSaves`). "Nothing dirty" → Save disabled/no-op.
On full success the modal reloads the page (same `window.location.reload()` SeedingModal uses).

## 8. Entry point + additive deprecation

**Entry point:** the nomination page's top-level admin pencil. `AdminManageTrigger` gains a
**"Manage page"** dropdown item → `ManageModal` (lazy, `ssr:false`). "Generate with AI"
(`SeedingModal`) and "Edit manually" (`ManualEditModal`) stay as-is. The standalone "Edit
layout" trigger stays (Page-Layout is now also a card in Manage). Confirm exact current
pencil/dropdown wiring during planning.

**Additive — delete nothing in Phase D.** Mark superseded code `@deprecated` (one-line pointer
to ManageModal) + add a tech-debt removal entry for each:
- `components/admin/manage/ManualEditModal/ManualEditModal.tsx` (note: its `/api/v2/admin/save`
  target is a dead 404 — do not resurrect; ManageModal uses `/admin/manage`).
- `components/admin/manage/shell/AdminFullScreenShell.tsx` + `StickyAccordionItem.tsx`.
- `components/nomination/EditNominationLayoutModal.tsx` (+ its standalone trigger). Its exported
  types are re-exported from the manifest, so it keeps compiling.

## 9. Testing

- Manifest derivations: `DEFAULT_NOMINATION_SECTIONS`, `defaultVisibilityFor`, labels, and
  default titles match today's values exactly (regression guard).
- `deriveOpsQueue` seeded from `loadRows` (existing rows with `id`): edits→updates,
  deletes→deletes, adds→inserts, reorder→updates (orderField).
- ManageModal save: a dirty content section + a title edit + a visibility toggle + hide-page →
  N content jobs + 1 page_config job, all polled to terminal; failure isolation per section.
- `/api/v2/admin/manage` route: POST save (queue + page_config) and GET poll; shared save
  service parity with the prior `/admin/seed` save behavior.
- ops-runner: `podcast_nomination_metadata.page_config` write policy + admin-ops `PageConfigSchema`
  (incl. `hidden`) accept/reject cases (worker test).
- Hide-page: non-admin SSR → `notFound`; admin SSR → page + banner.
- Reuse existing `useSectionSaves` / `RowListEditor` test patterns.

## 10. Tech-debt to record (docs/tech-debt.md)

1. **Removal follow-up** — delete `ManualEditModal`, `AdminFullScreenShell`,
   `StickyAccordionItem`, `EditNominationLayoutModal` (+ standalone trigger) once proven.
2. **Inline-editor decoupling** — audit + remove the page's inline per-section title/subtitle
   pencils per-affordance once the modal is proven (page renders read-only).
3. **page_config↔content key-rename migration** — debt (b) in §4; manifest bridge is the forward
   path.
4. **Fold ALL remaining sections into ManageModal as editor cards** — Tier-2
   (sponsor/hosts/supporters/featured_videos/deep_dive/share) **and** Tier-3
   (topics_carousel/stats/activity_chiron/related). Already recorded in `docs/tech-debt.md`.
5. **Carryover** — `Provider`/`ProviderName` union consolidation (from Phase C).