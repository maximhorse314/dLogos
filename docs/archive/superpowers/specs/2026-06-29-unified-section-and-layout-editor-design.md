# Unified section + layout editor — design

**Status:** Approved (design, staged) — PR1 (consolidation) + PR2 (layout/titles) in
scope; per-section generation (§D) deferred to its own spec. Reviewed by two
independent passes (see commit history).
**Surfaces:** admin Manage modal ↔ seed Review step; nomination ↔ podcast
**Related:** `docs/features/admin-ops/architecture.md`, `docs/tech-debt.md` (page_config cleanup)

## Goal / principle

**One implementation per concept, parameterized per surface.** Today the section
edit card and the page-layout card each exist as two parallel implementations that
must be edited in lockstep (ManageModal vs seed ReviewStep; nomination
`PageLayoutCard` vs podcast `PodcastLayoutReview`). Every change risks drift. After
this work, a change to "how a section card renders" or "how a layout section is
edited" is made **once** and applies to both flows and both surfaces. Per-surface
differences shrink to **data** (a manifest) + **one thin storage adapter**.

What is already shared (keep): `s.review.Component`, `RowListEditor`,
`SectionCardReview`, `SectionBody`, `PasteFromLLMPopover`, `CategoryChipsField`,
`EditableHeading`, `PageLayoutEditor`. What drifts (fix): the per-section card
*wiring* and the layout-card *wrapper/state*, duplicated across flows/surfaces.

### Reuse philosophy & boundaries (the bar)

The goal is **maximum reuse without over-coupling** — the explicit balance:

- **One configurable section+item editor.** There is ONE section-editing component
  (`SectionEditorCard`) + ONE row editor (`RowListEditor`); a *section* is just a
  **config** (`defineSection`): its label, prompt key, review component, table/scope,
  add affordances, single-vs-list. The same review + editing logic is reused across
  pages by varying that config — e.g. **`embedded_media` is reused by nomination (one
  "embedded media" section) and podcast (`clips_highlights` + `deep_dives`) with
  different labels, prompt keys, and asset types** via a shared factory
  (`podcastMediaSeedSection` today). Reusing a section on a new page = a new config
  entry (label/prompt/target), not a new component.
- **Share logic through primitives, not through coupling.** The shared building blocks
  (primitives + `defineSection` config + per-surface adapters) carry the common logic.
  We do NOT collapse genuinely-different things into one mega-component.
- **Two variants are fine.** Manage vs Review (and, where storage differs, nomination
  vs podcast) remain distinct shells/adapters; they share *most* logic via primitives.
  This — not a single forced implementation — is the chosen design.
- **The bar is "no critical drift," not "zero duplication."** A little duplication is
  acceptable; what's NOT acceptable is two copies of behavior that silently diverge
  (the lockstep edits we keep hitting). Critical, drift-prone logic (row grouping,
  add/scroll/error/seed mechanics, save shaping) lives once in a primitive. Cosmetic
  or surface-specific glue may be duplicated if folding it in would over-couple.

## A. `SectionEditorCard` — one card renderer

New `components/admin/ui/shared/SectionEditorCard.tsx`: renders ONE section's edit
card identically for both flows and surfaces. Owns everything currently duplicated:

- `SectionCardReview` wrapper: title = `section.label` (NOT editable — titles move to
  the layout card, §E), `status`, zod `errors`, save-`failure` pill, `footerRight`
  ("Post as @dlogosxyz" when `section.save.attributable`).
- Footer action row (one place, both flows), left→right:
  - **"Manually add"** — `addActions` (renamed from "Add …"); appends a *markerless*
    row → the **blue/purple** "New (unsaved)" group (§C).
  - `review.FooterActions` (e.g. the category picker).
  - **"Paste from AI"** — the existing copy-prompt/paste-back popover, renamed from
    "Paste from LLM". Only when `section.ai?.promptKey`.
  - **"Seed with AI"** + **"Revert"** — DEFERRED (§D). Not in the active scope; the
    card leaves footer slots for them so §D drops in without re-touching this file.
- `SectionBody` (loading/error/ready) + `<section.review.Component .../>`. (The
  per-section seed loading block is §D, deferred.)

Props (active scope — cohesive, ~10):
```
{ section, value: 'accordion id', items, onChange, disabled,
  status?, errors?, failure?,
  attributable?, postAsDlogos?, onPostAsDlogosChange?,
  promptStored?, promptsLoading?, ctx, onApplyPastedRows }
```
(§D later adds a small `seed?: { state, pulseText, error, onGenerate, onRevert,
canRevert }` sub-object — grouped, not six loose props, to keep the card a pure
renderer.) `ManageModal` and `ReviewStep` map their per-section state → these props
and render `<SectionEditorCard/>`. The duplicated JSX is deleted from both.

## B. One shared layout card, surface-parameterized

Collapse nomination `PageLayoutCard` + podcast `PodcastLayoutReview` into ONE
`PageLayoutCard` driven by a `LayoutSurfaceConfig`:
```
interface LayoutSurfaceConfig {
  manifest: { id; label; defaultTitle?; defaultSubtitle? }[];   // section identity + defaults
  pinnedSlot?: ReactNode;   // nomination pinned widgets + custom_title; podcast hero-stats
  extraSlot?: ReactNode;    // podcast pledge/boost
  // thin storage adapter — the ONLY per-surface logic:
  adapter: {
    load(pageConfig): { rows: LayoutRow[]; hidden: boolean; extras };
    // edits flow back through the surface's existing setters (see §save seam)
  };
}
```
Both surfaces edit visibility/order/**title/subtitle**/hidden through the same
`PageLayoutEditor` (already shared) inside this one card. Resets, AI-free,
drag-reorder, the footer reset toolbar — all single-source. Flip a behavior once →
both surfaces get it. (This is exactly the lockstep the user flagged: enabling
`editableHeadings` must be a one-line change, not two.)

## Save seam (per-surface adapter — NOT a plumbing merge)

Storage legitimately differs and stays behind the adapter:
- **nomination** page_config → `podcast_nomination_metadata.page_config` (upsert via
  `submitPageConfig`), held in `useManageDrafts` `pageConfigDraft`.
- **podcast** page_config → `podcasts.page_config` (the `page_layout` SeedSection +
  the page_config bundle that also carries similar_pods / additional_hosts).

The shared layout card calls surface-provided `onToggle/onReorder/onTitleChange/
onSubtitleChange/onHiddenChange/onReset*`; each surface wires those to its existing
state + save path. We do **not** merge the two save mechanisms (explicitly out of
scope — chosen "shared UI + thin adapter").

## C. Rows — three groups (existing · manual · AI-drafted), display-only

`RowListEditor` splits rows into three groups by marker (everywhere — manage + review,
both surfaces):
- **existing** (`id`) → solid card (saved rows). The ONLY group that paginates.
- **manually added** (markerless) → **blue/purple** dashed "New (unsaved)" container.
- **AI-drafted** (`_tempId`) → **gold** dashed "AI drafted" container.

**This is decoupled from the deferred per-section "Seed with AI" *button* (§D).** The
gold group is populated by whatever produced `_tempId` rows: TODAY that's the seed
wizard's bulk Generate (so the **Review step shows the gold group immediately**); LATER,
per-section generation (§D) drops its results into the same gold group with no extra
work. In the **Manage** modal there are no in-session AI rows until §D ships, so the
gold group simply doesn't appear there yet.

**Safety (per review — this re-groups `_tempId`, which was "established/solid"):**
- Keep `_tempId` as the row key (`defaultRowKey` stays `_tempId`-first) → focus
  retention while editing a freshly-generated row is preserved.
- The gold group must not re-sort/re-mount on edits (stable order) — no focus loss.
- `deriveOpsQueue` is unaffected (it ignores `_tempId` for save classification), so
  this is purely cosmetic for persistence — no save-correctness risk.
- Update `RowListEditor.softdelete.test` (asserts a `_tempId` row's delete/restore +
  DOM) and any test referencing "New (unsaved)" structure to the three-group DOM.

**Pagination: existing group only.** Manual + AI groups render in full (a handful of
rows); no per-group page state.

**Empty-state bug fix:** when there are no existing rows, a manually-added row
currently renders in the SOLID/normal card instead of the dashed group. A manual add
must ALWAYS land in the blue dashed group — even as the first item (the empty state
gives way to the dashed container, never the solid card). Root cause: the add path must
produce a *markerless* row and grouping must route markerless → dashed regardless of
whether existing rows exist.

Also: remove/namespace the **legacy** `components/admin/RowListEditor.tsx` (a second
copy still imported by `seedNomination/reviews/*`) so "one row list" is actually true.

## D. Per-section AI seeding (in-card) — DEFERRED to its own spec

> **DEFERRED (post-review).** This is a new generation *capability*, not reuse, and
> both reviews flagged real gaps. It is OUT of the current staged scope. The gold
> "AI drafted" row group (§C) ships now regardless and is where §D's results will land.
> Open questions a future spec MUST answer before building:
> - **Per-section run isolation.** `useSeedRunner`/`useBatchJobs` is a *whole-flow batch*
>   reducer (one `isRunning("generate")`; a per-section `reset()` clears the whole op
>   namespace). `useSectionSeed` must own per-section state, not alias the batch.
> - **Close-while-polling.** The manage modal blocks close only on `saves.isSaving`;
>   generation can be orphaned (cost incurred, result lost) on close. Needs a guard.
> - **Cost / guardrails.** One-click LLM spend per card in a flow whose model is "edit
>   what exists"; confirm `ops_runner_seeding_debug` guardrail applies + product sign-off.
> - **Revert vs dirty.** `dirty` diffs draft vs `originals`, not the pre-seed snapshot;
>   Revert must reconcile or it leaves the section spuriously dirty/clean.
> - **Nested overlays.** Edit-prompt modal launched from a popover inside FullScreenModal
>   — the popover's capture-phase outside-click guard won't match the modal's portal, so
>   the popover closes under the modal. Needs a deliberate focus/portal model.
> - **`PromptEditorBody` extraction** is only worth it once §D (its second consumer) ships.

The original §D design (kept below for that future spec):

Each generatable section can be seeded from its own card, using the existing generate
machinery (`useSeedRunner` / `submitGenerate` → poll → `resultToRows`). Owned by
`SectionEditorCard`; both flows wire `onSeedGenerate`/`seedState`/`seedError`.

**One shared seed mechanism (DRY).** The per-section seed logic lives in a SINGLE
shared hook — `useSectionSeed(section, ctx)` (built on `useSeedRunner`) — returning
`{ seedState, pulseText, error, generate(), applyResult }`. Every section in both
flows uses the same hook + the same `SeedWithAIPopover` + the same loading/error/gold
UI; there is no per-section copy of the generate/poll/apply logic. `applyResult` routes
the generated rows per the section's shape (append gold list rows, or replace the
single item + snapshot for Revert) using the section's existing `resultToRows` adapter.

**Trigger + popover.** "Seed with AI" opens a popover (same chrome as the paste
popover): copy "Seed more items with AI?", **top button "Yes"** (start generation),
**bottom button "Edit prompt"**. The popover closes on generation start or
outside-click.

**Edit prompt → modal wrapper (not inline).** "Edit prompt" opens the prompt editor
inside a reusable **modal wrapper** rather than expanding the popover. The modal owns
its chrome — heading + footer — and renders the EXACT shared prompt-editor *content*
(`PromptEditorBody`: system/user prompt, provider, model, tools, variable chips,
output schema) in its body; the footer **socket** hosts the actions (**Save prompt**
— in-place upsert, and Close). This is the same `PromptEditorBody` the Configure step
uses — one component, three mounts (Configure step, this modal, nowhere else). After
saving + closing the modal, the seed popover's primary button reads **"Yes,
generate"**; tapping it starts generation.

Rationale (per review): keeping the editor in a modal with its own heading/footer
sockets — instead of stuffed inline in a popover — keeps the popover small, reuses the
modal primitive's chrome, and puts the Save action where modal footers always live.

**Loading.** On "Yes, generate", a **slick seeding state** renders in the SAME slot
the gold container will occupy (below the existing + manual groups) — a dashed block
with the same pulsing per-section text used in the seed Generate step — and **polls**
until the job resolves. On completion this block is replaced in place by the gold
container of new items to review (§completion).

**Errors.** A failed generation surfaces identically to the seed flow: a banner in the
section heading + a sonner toast (classified via `describeOpsError`, Copy action with
the raw detail). `seedState='error'`, loading block clears.

**Completion.**
- **List sections:** the generated rows are appended as **AI-seeded (gold)** unsaved
  rows (carry `_tempId`); the loading block is replaced by the gold group. Admin
  reviews/edits, then the section's normal **Save** persists them (nothing written
  until Save).
- **Single-item sections** (description, categories, host & socials, similar pods,
  layout): generation **replaces** the single item's draft (shown in the gold state),
  after snapshotting the prior value. A **"Revert"** footer button restores that
  snapshot (and disappears once reverted / nothing to revert). Save persists.

This makes `SectionEditorCard` the one place per-section generation lives — so the
manage modal gains per-section seeding and the review step gains per-section "seed
more", identically. The seed wizard's Generate step is unchanged (bulk first-pass).

## E. Section titles/subtitles — only in the layout card (both surfaces)

- Remove the per-content-card title/subtitle `EditableHeading` from `ManageModal`
  (nomination). Card title becomes the plain `section.label`. (Because both flows now
  render `SectionEditorCard`, this removal applies to both surfaces structurally.)
- The layout card's section rows are the single place to edit title/subtitle, both
  surfaces. **Per-row pencil toggle:** each layout row shows its label + a **pencil
  icon**; the row is NOT editable by default. Tapping the pencil flips the row into
  edit mode: the label becomes an editable **title** input, and a **subtitle** field
  appears *below it* (growing the row's height). Subtitle is only shown in edit mode —
  collapsed otherwise. Tapping the pencil again (or blur/done) collapses back to the
  label; overrides persist in the draft. So `PageLayoutEditor`'s `editableHeadings` is
  refined to a per-row "expanded" state driven by the pencil, not always-on inputs.
- Restore/reset controls (order / visibility / titles) stay in the layout card's
  **bottom footer** (already implemented — keep there).
- The page-level `custom_title` (nomination hero title) is a separate field — keep it.
- Storage: `page_config.sections[].{title,subtitle}` (podcast schema/lib/registry
  already carry these — landed in the in-progress change; nomination already had them).

## F. Podcast page consumes the overrides

Thread `podcastSectionTitle(pageConfig.sections, id)` / `podcastSectionSubtitle(...)`
(in `lib/podcast/sections.ts`, already added) into the ~7 V3 section components that
render their own headers (CommunityHighlightsV2, V3NominationLeaderboard,
ShapeDiscussionSection, V3LatestEpisodes, V3CommunityLeaderboard, V3DiveDeeper,
V3SpotlightEpisode) — each gains optional `titleOverride`/`subtitleOverride` props,
defaulting to its current hardcoded heading. Nomination's page already consumes
overrides. This is the largest sub-task; it only touches headings, defaults preserved.

## Shared primitives — single-source across ALL cards

Every card on every surface/flow is built from the SAME primitives; no parallel
reimplementations. A change to any one applies everywhere:
- `SectionEditorCard` — the one section card (manage + review, both surfaces).
- `RowListEditor` — the one row list: scroll-into-view, add, soft-delete/restore, per-
  row zod errors (`FieldErrorProvider`), pagination (existing group only), AND the
  three-group split (§C). The legacy `components/admin/RowListEditor.tsx` is removed.
- `SectionCardReview` / `SectionBody` — card chrome (header/footer sockets, errors).
- `PageLayoutEditor` + the one `PageLayoutCard` (§B) — layout/visibility/title editing.
- `PasteFromAIPopover` (renamed `PasteFromLLMPopover`), `CategoryChipsField`,
  `EditableHeading` — already shared; keep single-source.
- (Deferred §D: `SeedWithAIPopover`, `PromptEditorBody`, `useSectionSeed`.)
The implementation audit verifies nothing re-implements scrolling, add, error display,
or button chrome outside these; anything that can't be folded is logged in
`docs/tech-debt.md`.

## Phasing (staged — generation deferred)

**PR1 — consolidation (do first):**
1. Extract `SectionEditorCard` (active props only, no seed) + adopt in `ManageModal`
   and `ReviewStep`, deleting the duplicated card JSX from both.
2. `RowListEditor` three-group split (§C: existing solid / manual blue-dashed /
   AI-drafted gold-dashed), pagination on the existing group only, the **empty-state
   fix**, and removal of the legacy `RowListEditor.tsx`. Update affected tests.
3. Rename "Add …" → "Manually add", "Paste from LLM" → "Paste from AI".

**PR2 — shared layout card + titles:**
4. Shared `PageLayoutCard` + `LayoutSurfaceConfig` (§B); both surfaces instantiate it;
   per-row **pencil toggle** revealing title + (below) subtitle (§E); resets in the
   bottom footer; strip nomination's per-card heading editing.
5. Podcast page-render consumption of title/subtitle overrides (§F).

**Deferred (own spec/branch):** §D per-section "Seed with AI" (button, popover,
`useSectionSeed`, edit-prompt modal, loading, Revert).

## Testing

- Unit: `RowListEditor` three-group split by marker + **existing-group-only pagination**
  + **empty→manual-add lands in the dashed group**; layout adapter load/applyEdit per
  surface; the shared `PageLayoutCard` renders both manifests.
- Component: `SectionEditorCard` renders its footer actions (Manually add / Paste from
  AI / FooterActions); the layout row **pencil toggle** revealing title/subtitle; the
  gold "AI drafted" group shows in the seed Review step; both `ManageModal` and
  `ReviewStep` existing suites updated + green.
- Keep app + ops-runner typecheck/tests green; `next lint` on changed files.

## Out of scope (this staged effort)

- **Per-section in-card "Seed with AI" (§D)** — deferred to its own spec (open questions
  listed in §D). The gold "AI drafted" row group (§C) still ships now.
- Merging the two page_config save mechanisms (kept per-surface behind the adapter).
- Reworking the seed wizard shell vs the single-step manage shell (only the card +
  layout card are unified).
- Deeper page_config column cleanup (tracked separately in `docs/tech-debt.md`).
