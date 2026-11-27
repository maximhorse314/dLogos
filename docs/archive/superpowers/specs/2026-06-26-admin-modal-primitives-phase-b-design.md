# Admin Modal Primitives — Phase B Design

**Status:** Planned
**Date:** 2026-06-26
**Architecture doc:** extends `docs/features/admin-ops/architecture.md` (update in the implementing PR)

## Where this sits

This is **Phase B** of a four-phase program to clean up the admin seeding/manage
surface and resolve parked tech debt:

- **A — Debug gates.** Three Vercel env gates for testnet (enable AI seeding ops /
  enable email ops / enable admin-manage ops) that gate Next→ops-runner submissions.
  Independent; sequenced alongside.
- **B — Primitives (this spec).** Extract a lazy full-screen modal primitive
  (single/multi-step) and an accordion section-container primitive (headless core +
  variant wrappers); recompose the existing seeding modal onto them with **zero
  visible behavior change**.
- **C — Optimistic + batched editing + one shared polling primitive.** Soft-delete /
  restore overlay, no backend call until Save, then one batched `/admin/write` job
  per section + a shared TanStack poll. Applied to the seeding Review step first.
- **D — Admin Manage modal.** A second instance of the modal primitive for the
  nomination page: accordion sections mirroring page titles/subtitles, editable
  section titles, and a Page-Layout section that replaces `EditNominationLayoutModal`.
  Depends on B + C.

Each phase gets its own spec → plan → implementation. This spec covers **B only**;
later phases are referenced where the B API must accommodate them.

## Tech debt this phase addresses or sets up

From `docs/tech-debt.md` (these were explicitly parked for "when we wire podcast-page
seeding"):

- **Extract the accordion container primitive (+ variants)** — `StickyAccordionItem`
  is the container card; the note says "Revisit when wiring podcast-page seeding."
  **B delivers this.**
- **Manage-mode modal primitive** — "a generic modal primitive whose body is a list of
  accordion-card sections… The seeding modal becomes one instance of it; a second
  instance is a manage-mode modal." **B delivers the primitive + the first instance
  (seeding); D delivers the second instance.**
- Batch status polling endpoint, section-key consolidation, ops-runner debug-stub seed
  gate, `EditNominationLayoutModal` stale-config resync — **out of scope for B**
  (C/D/A); listed here only for traceability.

## Goals

1. Two reusable admin UI primitives:
   - `FullScreenModal` — generalizes today's `AdminFullScreenShell` + a headless stepper.
   - `SectionCard` — generalizes today's `StickyAccordionItem` (headless core) + thin
     variant wrappers.
2. Recompose the existing `SeedingModal` onto both primitives.
3. Reorganize the admin module so UI primitives, shared section content, seeding, and
   (future) manage are cleanly separated.

## Non-goals (deferred)

- **No visible behavior change.** Same steps, same review cards, same footers, same
  close-blocking, same save-then-reload. A manual parity pass must show no diff.
- No new features: add-items-in-empty-review, soft-delete/restore overlay, batched
  save, shared polling, editable section titles/subtitles **are not wired** in B. Their
  **slots exist** in the `SectionCard` API (inert / off by default) so C and D bolt on
  without reshaping the primitive.
- No ops-runner changes. No schema/migration changes. No `@/`-shared contract file
  moves (zod schemas in `schemas/`, `constants/seedSectionRegistry.ts` stay put).

## Module reorganization

Target layout (UI components live under `ui/`; config/helpers do not):

```
components/admin/
  ui/
    primitives/            # generic, zero domain knowledge
      FullScreenModal.tsx        (was shell/AdminFullScreenShell.tsx + stepper)
      SectionCard.tsx            (was shell/StickyAccordionItem.tsx, headless core)
      SectionCard.PromptEditor.tsx
      SectionCard.Review.tsx
    shared/                # shared review CARD components (UI), used by seeding + manage
      RowListEditor.tsx, makeRowReview.tsx,
      WhyThisMattersReview.tsx, TopicsReview.tsx, PeopleReview.tsx,
      MediaLinksReview.tsx, EpisodeBreakdownReview.tsx, CategoriesReview.tsx,
      CommentsReview.tsx, UpdatesReview.tsx, SimilarPodsReview.tsx, …
  sections/                # config/helpers (NOT UI): per-section definitions
    registry/              (was manage/registry/*)
    sectionAdapters.ts     (was manage/SeedingModal/sectionAdapters.ts)
  seeding/                 # the seeding modal composition (was manage/SeedingModal/*)
    SeedingModal.tsx, useSeedingFlow.ts, seedClient.ts, _presentational.tsx,
    steps/{ConfigureStep,GenerateStep,ReviewStep}.tsx
  manage/                  # Phase D composition (empty until D)
  AdminEditButton.tsx      # repoint the dynamic() import to ../seeding/SeedingModal
```

Moves are mechanical (cut/paste + import rewrites). The lazy boundary is unchanged:
`AdminEditButton.tsx:41` keeps `dynamic(() => import(...), { ssr:false })`, only the
path changes. Nothing new enters the client bundle.

## `FullScreenModal` primitive

Generalizes `AdminFullScreenShell` (`components/admin/manage/shell/AdminFullScreenShell.tsx`).
**Preserve verbatim:** the full-screen `Dialog` chrome/classes, the React-tree
event-bubbling guards (`onPointerDown/Move`, `onMouseDown/Move`, `onClick`,
`onFocus/Blur` `stopPropagation`), and `closeBlocked` handling
(`onEscapeKeyDown`/`onPointerDownOutside`/`onInteractOutside` + the muted close button
+ tooltip).

**Add a headless stepper.** Proposed surface:

```ts
interface FullScreenModalStep {
  id: string;
  title: string;                 // step label for the progress component
  canAdvance?: boolean;          // gates the built-in "next" affordance
  // Footer for this step. Declarative descriptor for simple cases; render-fn
  // escape hatch for rich/conditional footers (seeding step 3 has several
  // sub-states: pre-save Save, all-failed Close, post-save summary + Close).
  footer?: FooterDescriptor | ((nav: StepNav) => React.ReactNode);
}

interface StepNav {
  index: number; total: number;
  next(): void; back(): void; goTo(i: number): void;
}

interface FullScreenModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;        // always shown
  closeBlocked?: boolean;
  closeBlockedMessage?: string;
  steps?: FullScreenModalStep[]; // omit / length 1 ⇒ single-step
  currentStepIndex?: number;     // controlled; consumer owns flow state
  onStepChange?: (i: number) => void;
  children: React.ReactNode;     // body for the current step (consumer renders)
}
```

Behavior:

- The modal owns the **header progress component** and renders it on the right of the
  header band — **only when `steps.length > 1`**. Single-step (or no `steps`) shows the
  **title text only**; the stepper component never mounts. (This is exactly today's 3-pill
  `stepIndicator`, lifted out of `SeedingModal.tsx` into the primitive.)
- The **footer** is the current step's `footer`. For `seeding` we pass a render-fn so
  the existing step-3 conditional footer survives unchanged; the manage modal (D) will
  pass a simple descriptor (one "Save changes" button).
- The consumer keeps owning data/flow logic (`useSeedingFlow` stays the source of truth
  for `currentStepIndex`, `canAdvance`, etc.); the primitive is controlled.

`SeedingModal.tsx` shrinks to: build `titleNode`, build the three `steps` (with the
existing per-step footers as render-fns), and render the current step's body — no
hand-rolled `headerRight` pills or footer `switch`.

## `SectionCard` primitive

Generalizes `StickyAccordionItem`
(`components/admin/manage/shell/StickyAccordionItem.tsx`). **Headless core** keeps the
sticky mechanics verbatim (`[overflow:clip] isolate`, `sticky top-0` header, optional
`sticky bottom-0` footer, `collapsible`/`disabled`, `data-accordion-value`). Callers
still wrap in `AccordionPrimitive.Root` at the parent.

Core slots (existing + new):

- `header` — sticky top row (title + controls). *(existing)*
- `subHeader` — optional **always-visible** row between header and body (e.g. episode
  picker). *(existing)*
- `subtitle` — **NEW**: renders **inside the collapsible body as its first child, above
  the items** (only visible when expanded). Distinct from `subHeader`.
- `footer` — optional sticky bottom action row. *(existing)*
- `children` — body. *(existing)*

New API affordances, **present but off/inert in B** (wired by C/D):

- `editableTitle` / `editableSubtitle` (default `false`) — inline-edit affordance on the
  header title and the body subtitle. **Off for seeding.** D turns them on so a manage
  section edits a page section's heading/subheading, persisted to
  `page_config.title/subtitle`.
- Footer **action slot** + **status/poll slot** + **copy-error affordance** — exposed in
  the core so C can drop in add-actions, the shared poller's status, and the existing
  copy-error pill without reshaping the primitive. In B these render today's behavior
  only (copy-error pill in Review; nothing extra in PromptEditor).
- `emptyState` (collapse-when-empty + "add items" button) — **slot defined, default
  inert in B**; C supplies the empty-review "add items" affordance.

**Variant wrappers** (thin, set header controls + footer; one use case each):

- `SectionCard.PromptEditor` — checkbox + expand-to-edit, provider tab-strip, prompt
  textarea, "Save" footer. This is today's **Configure-step** card. (Configure and a
  standalone prompt editor are the same use case — one variant. Add more variants only
  when a genuinely new use case appears.)
- `SectionCard.Review` — review-card body (one of the `ui/shared` review components),
  copy-error pill, footer add-action slot. This is today's **Review-step** card.

## Recomposition mapping

| Today | After B |
| --- | --- |
| `shell/AdminFullScreenShell.tsx` | `ui/primitives/FullScreenModal.tsx` (+ stepper) |
| `shell/StickyAccordionItem.tsx` | `ui/primitives/SectionCard.tsx` (headless core) |
| Configure step's accordion item markup | `SectionCard.PromptEditor` |
| Review step's accordion item markup | `SectionCard.Review` |
| `SeedingModal.tsx` header pills + footer switch | `steps[]` passed to `FullScreenModal` |
| `manage/SeedingModal/*` | `seeding/*` |
| `manage/reviews/*` | `ui/shared/*` |
| `manage/registry/*`, `sectionAdapters.ts` | `sections/*` |
| `AdminEditButton.tsx` dynamic import path | repointed to `seeding/SeedingModal` |

`useSeedingFlow` keeps owning all flow state and the generate/save handlers; only the
shell/footer wiring changes.

## Testing & verification (zero-behavior-change proof)

- `npx tsc --noEmit` green.
- `next lint` green (the build-time ESLint gotcha — `tsc`/jest miss disable-directive
  errors).
- Storybook stories: `FullScreenModal` (single-step heading-only + multi-step with
  stepper) and each `SectionCard` variant; `tags: ["autodocs"]`, titles under
  `Admin/Primitives/*`.
- Manual parity pass: "Seed with AI" on a nomination → Configure → Generate → Review →
  Save. Confirm identical steps/cards/footers/close-blocking and a successful
  save-then-reload. Spot-check a section whose generation fails (non-expandable, error
  pill, copy-error).
- Update the two parked `docs/tech-debt.md` entries (accordion primitive; manage-mode
  modal primitive) to point at the new primitives, and update
  `docs/features/admin-ops/architecture.md` to describe `FullScreenModal` + `SectionCard`.

## Risks

- **Sticky-positioning regressions.** The `[overflow:clip]`/`isolate`/`sticky` mechanics
  are subtle; preserve the exact classes when extracting. Storybook + manual scroll test
  both steps.
- **Footer render-fn vs descriptor.** Seeding's step-3 footer is genuinely conditional;
  keep it a render-fn to avoid lossy "descriptor-ization." The declarative descriptor is
  only for simple footers (manage in D).
- **Move churn.** The file moves touch many imports. Do moves + import rewrites as their
  own commit, separate from the primitive-API commit, so review can separate "pure move"
  from "behavior-shaped change."
```
