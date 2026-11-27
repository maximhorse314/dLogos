# Editable Section Headings on the Nomination Page

**Date:** 2026-04-27
**Status:** Draft — pending implementation plan
**Scope:** `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` and the five section components rendered inside it.

## 1. Goal

Let admins rename the visible `<h2>` heading of any of these five sections on a per-nomination basis, via the existing per-section pencil dropdown. Also flip the global default for the **context** section heading from "Why This Matters" to "The Case for This Conversation" so every nomination reads the new text out of the box.

## 2. Sections in scope

| Section ID | Component | Default heading (after this change) |
|------------|-----------|--------------------------------------|
| `context`    | `NominationContextSection`        | **The Case for This Conversation** *(was "Why This Matters")* |
| `voices`     | `NominationEmbeddedMediaSection`  | What People Are Saying |
| `catalysts`  | `NominationCatalystsSection`      | Key Catalysts |
| `updates`    | `NominationUpdatesSection`        | Updates |
| `shape`      | `ShapeDiscussionSection`          | Shape What Gets Discussed |

Out of scope: `supporters`, `related`, `deep_dive`, `saying`, `topics_carousel`, `stats`. Topics-carousel and stats have no visible heading; the others render headings but are intentionally excluded for now.

## 3. Global default rename

In `components/nomination/NominationContextSection.tsx`, the hardcoded `<h2>` text `"Why This Matters"` becomes `"The Case for This Conversation"`. The SEO truncation comment near the same block (`// Truncate "Why This Matters" if too long`) is updated to match the new label.

The following remain unchanged because they are internal IDs, admin-tooling labels, or backend identifiers — not user-facing strings on the nomination page:

- DB column `podcast_nomination_metadata.why_this_matters` and all SQL referencing it.
- API endpoints under `/api/v2/admin/why-this-matters/*` and `/api/v2/admin/seed-nomination/why-this-matters`.
- `SectionSeedDialog` `title="Why This Matters"` prop, the seeding-tracker `label: "Why This Matters"` entry, the admin generator section labels, and the prompt-config row.
- Edge function logging strings in `supabase/functions/podcast-nomination-votes-notifier`.
- The `WHY THIS MATTERS` link label in `components/petition/NavigationBar.tsx` (petitions, not nominations).

Rationale: the rename is a copy change on the public nomination page, not a feature rename. Touching the seeding/admin/petition labels would create unnecessary churn and risk breaking unrelated tests.

## 4. Storage

Extend the existing `NominationPageSection` interface in `components/nomination/EditNominationLayoutModal.tsx`:

```ts
export interface NominationPageSection {
  id: NominationSectionId;
  visible: boolean;
  order: number;
  title?: string;          // NEW — admin-set override; empty/missing = use default
}
```

Persistence reuses `podcast_nomination_metadata.page_config` (already JSON). No SQL migration. The existing metadata PATCH endpoint at `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts` already round-trips `page_config` verbatim, so it accepts the new optional field with no server change.

Empty-string and whitespace-only titles are normalised to `undefined` on save (treated as "reset to default"), so the JSON never carries a meaningless empty title.

## 5. Component contract

Each of the five section components gains:

| Prop | Type | Purpose |
|------|------|---------|
| `customTitle?` | `string` | When set and non-empty, renders in place of the default heading text. |
| `onEditHeading?` | `() => void` | Triggers heading edit mode (admin-only). |
| `onResetHeading?` | `() => void` | Clears the override (admin-only). |

Each component owns local UI state `isEditingHeading: boolean` plus a controlled draft string. When `isEditingHeading` is true the `<h2>` is replaced with an `<input>` of identical typography (`font-author text-2xl sm:text-4xl font-bold ... tracking-tight`) plus a transparent background and a subtle bottom-border accent (mirroring `HeroSection.tsx` lines 89–93). Keys: **Enter** = commit, **Esc** = cancel, **blur** = commit. Empty/whitespace commit = reset.

`onEditHeading` from the parent flips `isEditingHeading` to `true` and seeds the draft from the current displayed heading. The actual save call lives in the parent (so all five sections share one save path), invoked from the `<input>`'s commit handler via a separate `onSaveHeading(newTitle: string | null)` callback.

Refined prop set (final):

| Prop | Type | Purpose |
|------|------|---------|
| `customTitle?` | `string` | Override-aware default replacement. |
| `onSaveHeading?` | `(next: string \| null) => void` | Commit handler called by Enter/blur. `null` = reset. |
| `onResetHeading?` | `() => void` | Convenience for the dropdown's "Reset Heading" item. |

`onEditHeading` is **not** a prop on the section component — entering edit mode is purely local component state, flipped by a handler the section passes down to `AdminSectionControls` (see §6 for `AdminSectionControls`' own `onEditHeading` prop, which is the dropdown's invocation point).

## 6. AdminSectionControls changes

`components/admin/AdminSectionControls.tsx` adds two new optional handlers and renders them as new dropdown items, placed **before** the existing `Edit Manually`/`Seed with AI`/`Paste from Claude` items so heading actions visually group together at the top:

```ts
export interface AdminSectionControlsProps {
  isAdmin: boolean;
  onEditHeading?: () => void;        // NEW
  onResetHeading?: () => void;       // NEW — show only when override exists
  onEditManually?: () => void;
  onSeedWithAI?: () => void;
  onPasteFromClaude?: () => void;
  editLabel?: string;
  className?: string;
}
```

- **Edit Heading** — `Type` icon (lucide). Always rendered when `onEditHeading` is passed.
- **Reset Heading** — `RotateCcw` icon. Rendered only when `onResetHeading` is passed (parent passes it only when a custom title is currently active, so the item is self-hiding for sections still on the default).

The existing rule "render nothing if no handlers are provided" is preserved.

## 7. Voices section consolidation

`NominationEmbeddedMediaSection` currently renders its own bare pencil button (`components/nomination/NominationEmbeddedMediaSection.tsx` ~line 309) that opens the manage-media modal directly. To stay consistent with the other four sections, we replace that pencil with `AdminSectionControls`, mapping the existing manage-media action to `onEditManually` with `editLabel="Manage Media"`. New heading items render alongside it.

The empty-state pencil at line ~316 (admin-only "add media" affordance shown when there is no media yet) is left untouched — that one is content-creation, not section management.

## 8. Save path in the page

`pages/podcasts/[slug]/guests/[xHandle]/index.tsx` already holds `localPageConfig` (a `NominationPageConfig`) and PATCHes it through the metadata endpoint when `EditNominationLayoutModal` saves. We add one helper alongside that:

```ts
async function saveSectionTitle(
  sectionId: NominationSectionId,
  nextTitle: string | null,
) {
  // 1. Build the next config: clone localPageConfig.sections, find the entry,
  //    set/clear `title`. If the section isn't yet in saved config (because
  //    the nomination has never been customised), seed it from
  //    DEFAULT_NOMINATION_SECTIONS first.
  // 2. setLocalPageConfig(next) — optimistic update so the new heading sticks
  //    immediately in the UI.
  // 3. PATCH /api/v2/podcasts/{id}/nominations/{xHandle}/metadata with
  //    { page_config: next }.
  // 4. Invalidate the nominationMetadata TanStack query so a fresh server
  //    snapshot replaces the optimistic value on next read.
  // 5. On error, revert localPageConfig and toast.error("Couldn't save heading").
}
```

This helper is wired into each of the five section instances inside the existing `resolvedSections.map(...)` switch:

```tsx
<NominationContextSection
  ...existing props
  customTitle={section.title}
  onSaveHeading={(next) => saveSectionTitle("context", next)}
  onResetHeading={
    section.title ? () => saveSectionTitle("context", null) : undefined
  }
/>
```

The `onResetHeading` prop is passed as `undefined` when no override is active, which causes `AdminSectionControls` to omit the menu item.

## 9. Edge cases

- **Whitespace title.** Trimmed on commit. Empty-after-trim is treated as a reset.
- **Length cap.** Soft cap of 80 characters in the input (`maxLength={80}`). Headings beyond that wrap awkwardly at the existing `text-2xl sm:text-4xl` size.
- **Concurrent edits.** Last-write-wins via the metadata endpoint. The optimistic local state plus TanStack invalidation guarantees the latest server value re-hydrates.
- **Non-admin renders.** `customTitle` still applies (so visitors see the renamed heading), but no edit/reset items render — `AdminSectionControls` already short-circuits when `isAdmin` is false.
- **SSR.** `nominationMetadata.page_config.sections[].title` is hydrated through the existing TanStack cache the same way other page_config fields are, so the renamed heading appears in the SSR HTML for crawlers.

## 10. Storybook / tests

- `AdminSectionControls.stories.tsx`: add a story variant exercising the new heading items (with and without `onResetHeading`).
- Each section component: extend its existing story (where one exists) with a `customTitle` arg.
- Unit test for `saveSectionTitle`'s "section not yet in saved config" branch — it must clone `DEFAULT_NOMINATION_SECTIONS` rather than mutating the constant. (Pure helper extracted from the page if the testing surface is awkward in-place.)

## 11. Out of scope (explicit)

- Renaming the DB column, RPC names, or `/api/v2/admin/why-this-matters/*` endpoints.
- Per-podcast (rather than per-nomination) heading defaults.
- Editable headings for `supporters`, `related`, `deep_dive`, `saying`, `topics_carousel`, `stats`.
- Drag-to-reorder or visibility toggles for headings (those already live in `EditNominationLayoutModal`).
- Localisation of headings — copy is English-only today, and that is unchanged.

## 12. Acceptance criteria

1. Loading any nomination page (logged out or signed in) shows "The Case for This Conversation" instead of "Why This Matters" by default.
2. As an admin, the pencil dropdown on each of the five sections lists "Edit Heading" at the top.
3. Clicking "Edit Heading" turns the `<h2>` into an inline input with the same typography. Enter, blur, or clicking elsewhere commits; Esc cancels.
4. Saving a non-empty title persists it in `page_config.sections[<id>].title` and the new heading survives a hard reload (and shows in the SSR HTML).
5. Saving an empty/whitespace title clears the override; the section reverts to its default heading.
6. When an override is active, a second dropdown item "Reset Heading" appears and clears the override on click.
7. Non-admin visitors never see the dropdown items but always see the active title (override or default).
8. Existing layout modal (reorder/visibility) keeps working without regression — saved configs round-trip through the new optional `title` field untouched.
