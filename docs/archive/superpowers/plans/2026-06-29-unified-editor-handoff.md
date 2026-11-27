# Handoff — Unified section + layout editor (staged)

This is the kickstart context for implementing the unified section/layout editor refactor
in a fresh session. Read the spec first, then write a detailed plan, then build it.

## Authoritative design
**Spec:** `docs/superpowers/specs/2026-06-29-unified-section-and-layout-editor-design.md`
(read it fully — it has been reviewed by two independent passes and reflects every
decision). This handoff summarizes; the spec governs.

## Branch / worktree / integration strategy
- **Branch:** `feature/podcast-seeding-manage` (worktree:
  `/mnt/files/Projects/dLogos Worktrees/podcast-seeding-manage`). Do ALL work here.
- **Remote:** `dLogos` (github.com/dLogosOrg/dLogos). Push to this same branch.
- **PR:** `#1914` is already open **→ `develop`** and tracks this branch; pushing updates
  it. **Do NOT open another PR.** Finalize/mark it ready at the VERY END, once all staged
  work lands. PRs target `develop` (not `main`).
- Commit + push as you go; keep the branch green.

## Current git state (already done on this branch)
- Bug-fix + DRY commits already landed (page_config bundling + RPC removal, podcast
  admin-dropdown cleanup, layout reset-in-footer, categories chips/footer, prompt
  upsert/not-found, admin-pencil tooltip removed). See `git log`.
- **WIP foundation committed (`137264c64`)** — KEEPERS regardless of rework:
  - `schemas/admin-ops/podcastPageConfig.ts` — `page_config.sections[]` allows
    `title`/`subtitle`.
  - `lib/podcast/sections.ts` — `buildPodcastLayoutRows` preserves title/subtitle;
    `resetPodcastSectionOrder/Visibility`, `podcastSectionTitle/Subtitle` read helpers.
  - `constants/seedSectionRegistry.ts` — `page_layout` `buildWriteOps` persists
    title/subtitle.
  - `components/admin/ui/shared/PageLayoutEditor.tsx` + `PodcastLayoutReview.tsx` —
    currently have **always-on** editable headings. **These get reworked in PR2** to the
    per-row PENCIL toggle (collapsed by default; subtitle appears below on edit), and the
    same shared `PageLayoutCard` must serve nomination too.

## Scope = TWO staged PRs (per-section AI generation is DEFERRED — see spec §D)

### PR1 — consolidation (do first; low risk, high value)
1. **`RowListEditor` three groups** (`components/admin/ui/shared/RowListEditor.tsx`):
   existing (`id`) → solid (the ONLY group that paginates); manually-added (markerless)
   → **blue/purple** dashed "New (unsaved)"; AI-drafted (`_tempId`) → **gold** dashed
   "AI drafted". This is display-only/cosmetic — `deriveOpsQueue` ignores `_tempId`
   (no save-correctness change). Keep `_tempId` as the row key (focus retention). The
   gold group shows in the seed Review step immediately; in Manage it stays empty until
   §D. **Fix the empty-state bug:** a first manual add must land in the dashed group, not
   the solid card. **Remove the legacy** `components/admin/RowListEditor.tsx` (migrate the
   `seedNomination/reviews/*` importers to the shared one or confirm dead). Update
   `RowListEditor.softdelete.test` + `reviewSave.batched.test` to the new DOM.
2. **Extract `SectionEditorCard`** (`components/admin/ui/shared/SectionEditorCard.tsx`) —
   one card renderer adopted by BOTH `components/admin/manage/ManageModal/ManageModal.tsx`
   and `components/admin/seeding/steps/ReviewStep.tsx`, deleting the ~90% duplicated card
   JSX (SectionCardReview + addActions [Manually add, FooterActions, Paste-from-AI] +
   footerRight post-as + SectionBody + review.Component). Active props ONLY (no seed
   props — see spec §A). Keep it a PURE renderer; logic stays in the consumers.
3. **Renames:** "Add …" → **"Manually add"**; "Paste from LLM" → **"Paste from AI"**
   (rename `PasteFromLLMPopover` → `PasteFromAIPopover`, update copy/imports).

### PR2 — shared layout card + titles
4. **One shared `PageLayoutCard`** parameterized by a `LayoutSurfaceConfig`
   (manifest + pinnedSlot/extraSlot + thin load/save adapter); collapse nomination's
   `PageLayoutCard` and podcast's `PodcastLayoutReview` into it. **Per-row pencil toggle**
   reveals title + (below) subtitle editing; resets stay in the bottom footer. Wire
   nomination's title edits through its existing `setSectionTitle/Subtitle` →
   `pageConfigDraft`; **strip nomination's per-card heading editing** from `ManageModal`.
5. **Podcast page consumes overrides** — thread
   `podcastSectionTitle/Subtitle(pageConfig.sections, id)` into the ~7 V3 section
   components that render their own headers (CommunityHighlightsV2,
   V3NominationLeaderboard, ShapeDiscussionSection, V3LatestEpisodes,
   V3CommunityLeaderboard, V3DiveDeeper, V3SpotlightEpisode) via optional
   `titleOverride`/`subtitleOverride` props defaulting to today's hardcoded headings.

### DEFERRED — own future spec (do NOT build now)
Per-section in-card "Seed with AI" (button, popover, `useSectionSeed`, edit-prompt modal,
loading, Revert). Open questions in spec §D (run isolation vs the batch reducer,
close-while-polling, cost guardrails, Revert-vs-dirty, nested-overlay focus).

## Gotchas the reviews surfaced (don't relearn these)
- `useSeedRunner`/`useBatchJobs` is a WHOLE-FLOW batch reducer — not per-section (matters
  only for the deferred §D).
- Nomination titles are keyed by **page_config id** (a different id space than the
  registry/`manageSectionId`), bridged in `ManageModal` via the manifest; podcast uses
  the registry section ids. The shared layout adapter must respect each surface's id space.
- `setLayoutRows` already has a careful title/subtitle-preservation merge — reorder/toggle
  and title edits both write `pageConfigDraft.sections[]`; don't clobber.
- FullScreenModal swallows `pointerdown` in the bubble phase — that's why popovers use a
  capture-phase outside-click listener. Reuse that pattern, don't fight it.
- `useSectionSaves` already bundles page_config-writing sections into one job (do not
  regress that when touching save wiring).

## Constraints / definition of done (every task)
- TDD where logic is testable (RowListEditor grouping + empty-state; layout adapter).
- Keep green: `npx tsc --noEmit` (app) AND `cd ops-runner && npm run typecheck && npm test`.
- App tests: `npx jest components/admin hooks/queries services/admin services/seeding`.
  (Pre-existing known failure: `pages/api/v2/admin/__tests__/seed.save.test.ts` — 5 cases,
  documented in `docs/tech-debt.md`, NOT caused by this work.)
- `next lint` on changed files (warnings-only OK; the podcast registry files use single
  quotes by convention).
- Update `docs/features/admin-ops/architecture.md` for the consolidation; log any deferred
  cleanup in `docs/tech-debt.md`.
- DRY/YAGNI: `SectionEditorCard` is a pure render component; one row list; no per-group
  pagination; no `_aiSeeded` marker/tint (gold group keys off `_tempId`).

## How to start
1. Read the spec end-to-end.
2. Use `superpowers:writing-plans` to produce `docs/superpowers/plans/2026-06-29-unified-editor.md`
   (bite-sized TDD tasks for PR1 then PR2).
3. Execute with `superpowers:subagent-driven-development` (or `executing-plans`),
   committing + pushing per task, keeping typecheck/tests green.
