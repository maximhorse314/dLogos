// components/admin/seeding/types.ts
//
// Shared types for SeedingModal, the section registries, and review components.

import type { ComponentType } from 'react';
import type { ZodTypeAny } from 'zod';

import type { ProviderName } from '@/constants/providers';
export type { ProviderName };
export type ProviderTool = 'web_search' | 'x_search';
export type Surface = 'podcast' | 'nomination' | 'speaker';

export type ModalContext = {
  // Podcast/nomination surfaces. Speaker sections leave these undefined and use
  // profile_id instead (a speaker page has no podcast).
  podcast_id?: string;
  podcast_name?: string;
  podcast_slug?: string;        // podcast surface: used by section loadRows
  podcast_description?: string | null;
  x_handle?: string;            // includes leading '@' when present
  nominee_name?: string;
  // The speaker's (speaker surface) or nominee's (nomination surface) profiles row.
  // `profile_slug` is the canonical URL id section loadRows fetch existing rows by —
  // the only one an X-less nominee has.
  profile_id?: string;
  profile_slug?: string;
  speaker_name?: string;
  // Additional context fields (transcript, candidates, etc.) can be added without
  // breaking the registry — section-specific `variables` callbacks read what they need.
  [k: string]: unknown;
};

// TODO(TD-003.T2.4): Make reviewProps type-safe via generic ManageSection<TRow, TReviewProps>.
export type ReviewProps<TRow = unknown> = {
  items: TRow[];
  onChange: (next: TRow[]) => void;
  disabled?: boolean;
  // Optional label customisations passed via `reviewProps` in the registry.
  title?: string;
  emptyMessage?: string;
  addRowLabel?: string;
  helperText?: string;
  placeholder?: string;
  minHeight?: number;
  showTitle?: boolean;
  // When true, suppress the review component's own inline Add-row button
  // because the section footer (in SeedingModal) renders one instead.
  hideInternalAdd?: boolean;
  // Per-row zod schema (from the section's review slot). When set, the review
  // validates each row and shows destructive field styling + messages.
  rowSchema?: ZodTypeAny;
  // The page the section edits (podcast_id, …), for a review that reads more than
  // its rows — e.g. the featured-episode picker searching the show's feed.
  context?: ModalContext;
  // Component-specific extras allowed
  [k: string]: unknown;
};

/**
 * Per-section setup form rendered between the configure-step accordion's
 * sticky header and its prompt-editor body. Use this when the section's
 * prompt template references variables the modal can't infer from
 * `ModalContext` alone (e.g. episode_breakdown needs `episodeTitle` +
 * `transcript`, which only the admin can supply).
 *
 * The component receives the current input map, an onChange to mutate a
 * single key, the modal context, and a disabled flag tied to save state.
 * Field names should match the variables consumed by the section's
 * `variables(ctx)` callback so they merge cleanly into the runtime context.
 */
export type SetupComponentProps = {
  inputs: Record<string, string>;
  onChange: (key: string, value: string) => void;
  context: ModalContext;
  disabled?: boolean;
};

/**
 * Footer Add button. Receives the current items array and returns the next
 * array. Sections that need multiple add buttons (e.g. topics_questions
 * exposes "Add topic" and "Add question") provide multiple actions; sections
 * that only need one row factory can use the `addOne()` sugar. The review
 * component should set `hideInternalAdd` so internal adders don't compete.
 */
export type AddAction = {
  label: string;
  apply: (current: unknown[], ctx: ModalContext) => unknown[];
};

/**
 * A footer button that expands a panel INSIDE the section card (just above the
 * footer) instead of opening a popover — a popover portals to <body> at z-50 and
 * lands under the Admin Hub's dialog. One panel is open at a time per card.
 */
export type FooterPanel<TRow = unknown> = {
  id: string;
  label: string;
  Panel: ComponentType<{ items: TRow[]; onChange: (next: TRow[]) => void; disabled?: boolean }>;
};

/**
 * AI-generation capability. Present when the section participates in the
 * Configure → Generate steps of the seeding flow. Omit it for manage-only
 * sections — consumers gate the AI legs on `section.ai` being defined, so
 * `promptKey` / `variables` are guaranteed whenever the slot exists (no more
 * `aiGenerationSupported` + non-null-assertion dance).
 */
export type AiCapability = {
  promptKey: string;                                       // 'nomination.catalysts'
  variables: (ctx: ModalContext) => Record<string, string | number>;
  parserSection?: string;                                  // defaults to section id; for /ai/generate
  /**
   * Optional setup form (rendered as the SectionCard's subHeader).
   * Section authors register their own component and validator; the modal
   * stays generic — no per-section code in SeedingModal.
   */
  SetupComponent?: ComponentType<SetupComponentProps>;
  /**
   * Returns a human-readable error string when the section's setup inputs
   * are incomplete (which disables the Generate button), or null when ok.
   */
  validateSetup?: (inputs: Record<string, string>, context: ModalContext) => string | null;
};

/**
 * Background-job capability — a section the seed flow can START but not draft:
 * its content is made elsewhere, over minutes (the featured episode's breakdown is
 * the episode worker's pipeline, not an ops-runner prompt). Configure renders its
 * setup form; Generate calls `start` once; the Generate and Review steps then show
 * `startedMessage` as a neutral status — nothing is polled and nothing is reviewed.
 */
export type JobCapability = {
  SetupComponent: ComponentType<SetupComponentProps>;
  /** Blocks Generate while the setup is incomplete (null when ready). */
  validateSetup?: (inputs: Record<string, string>, context: ModalContext) => string | null;
  /** What the section does, shown where a prompt section shows its prompt editor. */
  configureNote: string;
  /** Kick the work off. Throws (with a user-facing message) if it couldn't be started. */
  start: (inputs: Record<string, string>, context: ModalContext, opts: { accessToken: string }) => Promise<void>;
  /** Shown once started: what is happening and where the result will appear. */
  startedMessage: string;
};

/**
 * Manage capability — loading existing persisted rows for the Manage flow.
 * Omit for AI-only sections that never read prior state.
 */
export type ManageCapability = {
  loadRows: (ctx: ModalContext, opts: { accessToken: string | null }) => Promise<unknown[]>;
};

/**
 * Save capability. Saves go through `/api/v2/admin/manage` (Manage) or
 * `/api/v2/admin/seed` (Seed), which build the writes server-side from
 * `SEED_SECTIONS[id].buildWriteOps` (constants/seedSectionRegistry.ts); the
 * section only declares what the client needs to shape the edit queue.
 */
export type SaveCapability = {
  /**
   * When present, `deriveOpsQueue` stamps this column with the row's
   * array-position index before diffing. Ordering sections must declare
   * the column that carries their sort order so reorders become updates
   * and inserts carry the correct positional value.
   * Examples: 'order' (embedded_media), 'display_order' (catalysts).
   */
  orderField?: string;
  attributable: boolean;                                   // shows "Post as @dlogosxyz" toggle
};

/**
 * Review capability — the per-section review/edit UI and its add affordances.
 * Always present (every section renders a review component).
 */
export type ReviewCapability<TRow = unknown> = {
  Component: ComponentType<ReviewProps<TRow>>;
  props?: Record<string, unknown>;
  /**
   * Per-row zod schema — the single source for "what's a valid row" in this
   * section. Drives inline review validation (destructive field + message) and
   * the save gate (block + sonner) in both the seed and manage flows. Reuses the
   * section's seed item-schema where one exists (schemas/seeding/*).
   */
  rowSchema?: ZodTypeAny;
  addActions?: AddAction[];
  /**
   * Custom footer control rendered in the section card's footer alongside the Add
   * buttons + Paste-from-LLM. Receives the section's current draft items and an
   * `onChange` to write them back. Use for an add affordance that isn't a simple
   * "append a blank row". Anything that needs room to interact (a picker, a
   * text input) is a `panels` entry instead.
   */
  FooterActions?: ComponentType<{ items: TRow[]; onChange: (next: TRow[]) => void; disabled?: boolean }>;
  /** Footer buttons that each expand a panel in the card — e.g. Add category / Add tags. */
  panels?: FooterPanel<TRow>[];
  /**
   * Like FooterActions, but on the footer's right — for the section's one weighty
   * action (e.g. the featured episode's Generate breakdown).
   */
  FooterRight?: ComponentType<{ items: TRow[]; onChange: (next: TRow[]) => void; disabled?: boolean }>;
  /**
   * True for sections whose drafts array always holds a single object (the
   * full payload sits on items[0]). Drives:
   *   - the paste drawer's "Replace existing item" toggle (defaults ON and
   *     is disabled for these sections — paste always replaces);
   *   - the footer Add button label/behavior (adds nested rows, not new
   *     top-level items).
   */
  singleItem?: boolean;
  /**
   * When true, the section's rows can be collapsed/expanded in manage UIs.
   * Currently unused — reserved for the manual-edit modal.
   */
  collapsible?: boolean;
};

/**
 * A seedable/manageable section, composed of capability slots:
 *   - `ai`     (optional) — Configure/Generate steps; absent = manage-only.
 *   - `job`    (optional) — a seed-flow section that starts background work
 *                           instead of drafting rows (see JobCapability).
 *   - `manage` (optional) — loading existing rows for the manual-edit flow.
 *   - `save`   (required) — building the DB write op(s) + attribution.
 *   - `review` (required) — the review/edit UI.
 *
 * Splitting into slots makes capabilities type-correct: an AI-only section
 * can't reference `loadRows`, and a section with an `ai` slot is guaranteed a
 * `promptKey` — no `aiGenerationSupported` flag or `!` assertions needed.
 */
export type ManageSection<TRow = unknown> = {
  id: string;                                              // 'catalysts'
  label: string;                                           // 'Key Catalysts'
  /**
   * Which page surface this section belongs to. Drives registry filtering
   * (PODCAST_SECTIONS vs NOMINATION_SECTIONS) and lets shared consumers
   * disambiguate sections that share an id across surfaces (e.g.
   * `topics_questions` exists on both podcast and nomination).
   */
  surface: Surface;
  defaultSelected?: boolean;
  /** When true, the section is hidden from the modal entirely. */
  disabled?: boolean;

  ai?: AiCapability;
  job?: JobCapability;
  manage?: ManageCapability;
  save: SaveCapability;
  review: ReviewCapability<TRow>;
};

// Per-section override staging (toggle ON in the editor)
export type PromptOverride = {
  user_prompt?: string;
  system_prompt?: string;
  provider?: ProviderName;
};

export type GenerateStats = {
  elapsed_ms?: number;
  tokens_in?: number;
  tokens_out?: number;
  cached?: boolean;
};

export type GenerateStatus =
  | { kind: 'idle' }
  | { kind: 'running' }
  // `elapsedMs` is the CLIENT wall-clock (submit → poll resolved) the admin
  // waited; `stats` is the worker's own generation stats (pure-LLM time, tokens,
  // cache). Kept separate so threading worker stats later can't collide with the
  // wall-clock. ApplyStatus.done carries the same `elapsedMs` for consistency.
  | { kind: 'ready'; rows: unknown[] | string; stats?: GenerateStats; elapsedMs?: number }
  | { kind: 'error'; message: string; detail?: string };

export type ApplyStatus =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; itemsCreated: number; elapsedMs?: number }
  | { kind: 'error'; message: string; detail?: string };

export type SectionRuntimeState = {
  generate: GenerateStatus;
  apply: ApplyStatus;
};

/**
 * Type-safe registry entry constructor.
 *
 * Accepts a fully-typed `ManageSection<TRow>` — so a section's `review.Component`
 * and any other `TRow`-shaped fields are all
 * checked against one `TRow` at the declaration site — and returns the
 * row-erased `ManageSection` the registries store in their heterogeneous arrays.
 *
 * This centralises the single unavoidable variance erasure (a
 * `ComponentType<ReviewProps<SpecificRow>>` is not assignable to
 * `ComponentType<ReviewProps<unknown>>` because component props are
 * contravariant) in ONE place, instead of an `as unknown as` cast on every
 * section's `ReviewComponent`. Declare sections as
 * `defineSection<TopicRow>({ ... })` and the wiring type-checks for free.
 */
export function defineSection<TRow>(section: ManageSection<TRow>): ManageSection {
  return section as unknown as ManageSection;
}

/**
 * Sugar for the common case: a section that just wants one "Add row" button
 * in the footer. Returns a one-entry `addActions` array.
 */
export function addOne<T>(
  factory: (ctx: ModalContext) => T,
  label = 'Add row',
): AddAction[] {
  return [
    {
      label,
      // Append — new rows go to the BOTTOM (after established rows and any
      // previously-added new rows), consistently in both the manage and
      // seed-review flows. The dashed "New (unsaved)" card renders below the
      // existing rows and the modal scrolls the newest row into view.
      apply: (items, ctx) => [...items, factory(ctx)],
    },
  ];
}

