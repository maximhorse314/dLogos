// components/admin/manage/reviews/RowListEditor.tsx
//
// Generic row-list editor. Renders all rows inside a single rounded card
// separated by dividers. Optional up/down/delete column docks on the right
// of each row — order controls are hidden by default (set
// `showOrderControls` to true for sections where order actually matters,
// e.g. embedded media). Used by the seeding review components.
//
// Optional "draft row" mode (Task 1.2 extension):
//   When `prependEmptyRow=true`, the editor maintains a single
//   draft row at the top of the list, initialised via `addRowFactory()`
//   (or `null` when no factory is supplied — in which case the draft
//   slot is omitted and the editor falls back to its plain behavior).
//   The draft row is local state — it is NOT included in `items` and is
//   NOT emitted via `onChange`. The parent observes the draft via the
//   optional `onDraftChange(draft)` callback and is responsible for
//   combining `[draft, ...items]` when persisting (e.g. on save).
//   This keeps the component itself simple — it never decides when a
//   draft is "ready"; the parent does.
//
//   When `separatorAfterPrepended=true`, a divider is rendered between
//   the draft card and the existing items.
//
// Default behavior (both new props omitted / false): identical to the
// pre-extension RowListEditor.

"use client";

import React from "react";
import type { ZodTypeAny } from "zod";
import { ChevronDown, ChevronUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getRowErrors } from "@/utils/admin/validateRows";
import { scrollRowIntoView } from "@/utils/admin/scrollRowIntoView";
import { FieldErrorProvider } from "@/components/admin/manage/fields/FieldErrorContext";

// Resolve a stable React key for a row, in priority order:
//   1. `_tempId` (client-assigned marker on newly-added rows)
//   2. `id`      (persisted row identifier)
//   3. index     (fallback — no identity available)
// Tempid-first ordering is what lets newly-added rows keep their input
// focus across re-renders while the admin types.
function defaultRowKey<T>(item: T, idx: number): string | number {
  if (item && typeof item === "object") {
    const r = item as { _tempId?: unknown; id?: unknown };
    if (typeof r._tempId === "string") return r._tempId;
    if (typeof r.id === "string") return r.id;
  }
  return idx;
}

export interface RowListEditorProps<T> {
  items: T[];
  onChange: (next: T[]) => void;
  /** Render the row content (everything except the up/down/delete controls). */
  renderRow: (item: T, idx: number, onItemChange: (next: T) => void) => React.ReactNode;
  /**
   * Stable key per row. When absent, defaults to `_tempId` (client-assigned
   * marker on newly-added rows) → `id` (persisted row) → idx fallback.
   * The tempId-first ordering matters because React resets the input's
   * uncontrolled focus state on key changes; without it, adding a new
   * row above an existing one would steal focus from whatever the admin
   * was typing into.
   */
  getKey?: (item: T, idx: number) => string | number;
  /** When provided, an "Add row" button appears at the bottom and calls this. */
  onAddRow?: () => T;
  addLabel?: string;
  /** Empty-state message when items.length === 0. */
  emptyMessage?: string;
  /** Disable all controls (e.g. while saving). */
  disabled?: boolean;
  /**
   * Show up/down move buttons. Defaults to false because most review shapes
   * (topics, comments, updates, catalysts) don't have a meaningful order on
   * the read side. Embedded media is the one shape where ordering matters
   * (carousel position) and opts in.
   */
  showOrderControls?: boolean;
  /**
   * Suppress the bottom Add-row button. Used when a parent surface (e.g. the
   * seeding modal's section footer) renders its own Add button instead.
   */
  hideInternalAdd?: boolean;
  /**
   * When true, the editor renders an extra "draft" row at the top of the
   * list. The draft is local state — it never enters `items` and is never
   * emitted via `onChange`. The parent harvests it via `onDraftChange`.
   * Defaults to `false` (= no draft slot).
   */
  prependEmptyRow?: boolean;
  /**
   * When `prependEmptyRow=true`, this factory produces the initial draft
   * value (and any subsequent reset value when the parent clears the
   * draft via `draftResetSignal`). If omitted while `prependEmptyRow` is
   * true, the editor falls back to plain behavior — the prepend slot is
   * dropped because there is nothing to seed it with.
   */
  addRowFactory?: () => T;
  /**
   * Render a divider between the draft card and the rest of the list.
   * Defaults to `false`. Has no effect unless `prependEmptyRow=true`.
   */
  separatorAfterPrepended?: boolean;
  /**
   * Notified whenever the draft row changes. The parent is responsible
   * for combining `[draft, ...items]` on save and resetting the draft
   * (by bumping `draftResetSignal`) once persisted.
   */
  onDraftChange?: (draft: T) => void;
  /**
   * Bumping this value resets the draft row to a fresh `addRowFactory()`.
   * Use after a parent has harvested the current draft + saved.
   */
  draftResetSignal?: number;
  /**
   * When `items.length > pageSize`, the editor shows a Prev / Next paginator
   * below the card and only renders one page of rows at a time. The draft
   * row (if any) always sits on page 1. Indices passed to `replaceAt` /
   * `move` / `remove` remain global — pagination is display-only. Defaults
   * to `10`. Set to `0` to disable pagination entirely.
   */
  pageSize?: number;
  /**
   * Per-row zod schema. When set, each row is validated and its field errors are
   * provided to the row's fields (LabeledField/UrlField with a matching `name`
   * show destructive styling + message), and invalid rows get a destructive ring.
   * Internal markers (id/_tempId/_deleted) are stripped before validation.
   */
  rowSchema?: ZodTypeAny;
}

export function RowListEditor<T>({
  items,
  onChange,
  renderRow,
  getKey,
  onAddRow,
  addLabel = "Add row",
  emptyMessage = "No items.",
  disabled = false,
  showOrderControls = false,
  hideInternalAdd = false,
  prependEmptyRow = false,
  addRowFactory,
  separatorAfterPrepended = false,
  onDraftChange,
  draftResetSignal = 0,
  pageSize = 10,
  rowSchema,
}: RowListEditorProps<T>) {
  // Per-row validation errors (null when valid / no schema). Wrapping each row's
  // body in a FieldErrorProvider lets its LabeledField/UrlField (matched by
  // `name`) self-render the destructive style + message.
  const errorsFor = (item: T): Record<string, string> | null =>
    rowSchema ? getRowErrors(rowSchema, item) : null;
  // Draft state lives only when both flags are set. We initialise lazily so
  // the factory only runs when actually needed, and re-seed whenever
  // `draftResetSignal` increments.
  const draftEnabled = prependEmptyRow && !!addRowFactory;
  const [draft, setDraft] = React.useState<T | null>(() =>
    draftEnabled ? addRowFactory!() : null,
  );
  React.useEffect(() => {
    if (!draftEnabled) {
      setDraft(null);
      return;
    }
    setDraft(addRowFactory!());
    // We deliberately depend on draftResetSignal here, not addRowFactory —
    // the parent rebuilds the factory on every render, so listening to it
    // would loop. Resets are explicit via draftResetSignal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftEnabled, draftResetSignal]);

  const move = (idx: number, dir: "up" | "down") => {
    const target = dir === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= items.length) return;
    const next = items.slice();
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };
  const remove = (idx: number) => {
    // Soft-delete EVERY row (new + existing) so delete/restore behaves identically
    // across the manage + seed flows. A soft-deleted new row (no id) is simply
    // skipped on save — deriveOpsQueue ignores `_deleted` rows without an id.
    const next = items.slice();
    next[idx] = { ...items[idx], _deleted: true } as T;
    onChange(next);
  };
  const restore = (idx: number) => {
    const next = items.slice();
    const { _deleted: _, ...rest } = next[idx] as { _deleted?: boolean; [k: string]: unknown };
    next[idx] = rest as T;
    onChange(next);
  };
  const replaceAt = (idx: number, value: T) => {
    const next = items.slice();
    next[idx] = value;
    onChange(next);
  };

  const updateDraft = (next: T) => {
    setDraft(next);
    onDraftChange?.(next);
  };

  const showDraftCard = draftEnabled && draft != null;

  // Three display groups, decided purely by markers (cosmetic — deriveOpsQueue
  // classifies saves by `id` only and ignores `_tempId`):
  //   id        → existing  (solid card; the ONLY group that paginates)
  //   _tempId   → AI-drafted (gold dashed "AI drafted")
  //   neither   → manual    (blue dashed "New (unsaved)")
  const rowGroup = (item: T): "existing" | "ai" | "manual" => {
    const r = item as unknown as { id?: unknown; _tempId?: unknown };
    if (typeof r?.id === "string") return "existing";
    if (typeof r?._tempId === "string") return "ai";
    return "manual";
  };
  const existingItems: T[] = [];
  const aiItems: T[] = [];
  const manualItems: T[] = [];
  const existingIdxMap: number[] = [];
  const aiIdxMap: number[] = [];
  const manualIdxMap: number[] = [];
  items.forEach((item, idx) => {
    const g = rowGroup(item);
    if (g === "existing") { existingItems.push(item); existingIdxMap.push(idx); }
    else if (g === "ai") { aiItems.push(item); aiIdxMap.push(idx); }
    else { manualItems.push(item); manualIdxMap.push(idx); }
  });
  const hasExistingRows = existingItems.length > 0;
  const hasManualRows = manualItems.length > 0;
  const hasAiRows = aiItems.length > 0;
  const showEmptyCard = !showDraftCard && !hasExistingRows && !hasManualRows && !hasAiRows;

  const rootRef = React.useRef<HTMLDivElement>(null);
  const prevManualCount = React.useRef(manualItems.length);
  React.useEffect(() => {
    if (manualItems.length > prevManualCount.current) {
      const all = rootRef.current?.querySelectorAll<HTMLElement>("[data-row-new]");
      scrollRowIntoView(all && all.length ? all[all.length - 1] : null);
    }
    prevManualCount.current = manualItems.length;
  }, [manualItems.length]);

  // Pagination — display-only; only paginates the existing-rows card (id rows).
  // Manual and AI groups render in full (typically a handful of items each).
  const paginatedItems = existingItems;
  const paginatedIdxMap = existingIdxMap;
  const paginate = pageSize > 0 && paginatedItems.length > pageSize;
  const totalPages = paginate ? Math.ceil(paginatedItems.length / pageSize) : 1;
  const [page, setPage] = React.useState(1);
  React.useEffect(() => {
    if (page > totalPages) setPage(Math.max(1, totalPages));
  }, [page, totalPages]);
  const pageStart = paginate ? (page - 1) * pageSize : 0;
  const pageEnd = paginate ? Math.min(paginatedItems.length, pageStart + pageSize) : paginatedItems.length;
  const visibleItems = paginate ? paginatedItems.slice(pageStart, pageEnd) : paginatedItems;
  const visibleIdxMap = paginate ? paginatedIdxMap.slice(pageStart, pageEnd) : paginatedIdxMap;

  // Shared dashed-group renderer (blue "New (unsaved)" for manual rows, gold
  // "AI drafted" for _tempId rows). Identical chrome; only color + label differ.
  const renderDashedGroup = (
    groupItems: T[],
    idxMap: number[],
    opts: {
      tone: "manual" | "ai";
      listAttr: "data-row-list-new" | "data-row-list-ai";
      heading: string;
    },
  ) => {
    if (groupItems.length === 0) return null;
    const tone =
      opts.tone === "ai"
        ? { border: "border-dld-gold2/50", head: "bg-dld-gold2/10 text-dld-goldInk", chip: "bg-dld-gold2/15 text-dld-goldInk" }
        : { border: "border-primary/40", head: "bg-primary/5 text-primary", chip: "bg-primary/10 text-primary" };
    return (
      <div {...{ [opts.listAttr]: "" }} className={`rounded-xl border-2 border-dashed ${tone.border} bg-card overflow-hidden divide-y`}>
        <div className={`px-5 py-2 ${tone.head} text-[11px] font-semibold uppercase tracking-wide flex items-center gap-1.5`}>
          {opts.tone === "ai" && <Sparkles className="h-3 w-3" />}
          {opts.heading}
        </div>
        {groupItems.map((item, sliceIdx) => {
          const idx = idxMap[sliceIdx];
          const key = getKey ? getKey(item, idx) : (defaultRowKey(item, idx) ?? `${opts.tone}-${idx}`);
          const isDeleted = !!(item as { _deleted?: boolean })._deleted;
          const rowErrors = isDeleted ? null : errorsFor(item);
          return (
            <div
              key={key}
              data-row-new={opts.tone === "manual" || undefined}
              className={`group relative isolate flex items-start gap-4 px-5 py-4${isDeleted ? " opacity-50" : ""}${rowErrors ? " ring-1 ring-inset ring-destructive/50" : ""}`}
            >
              {isDeleted && <div className="pointer-events-none absolute inset-0 rounded bg-black/40 z-10" />}
              <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone.chip} text-[11px] font-semibold tabular-nums mt-0.5`}>
                {opts.tone === "ai" ? <Sparkles className="h-3 w-3" /> : "+"}
              </div>
              <div className="flex-1 min-w-0">
                {!isDeleted && (
                  <FieldErrorProvider errors={rowErrors ?? {}}>
                    {renderRow(item, idx, (next) => replaceAt(idx, next))}
                  </FieldErrorProvider>
                )}
              </div>
              <div className="flex flex-col items-center gap-0.5 shrink-0 relative z-20">
                {isDeleted ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => restore(idx)} disabled={disabled} className="h-7 px-2 rounded-md text-xs">Restore</Button>
                ) : (
                  <Button type="button" size="sm" variant="ghost" onClick={() => remove(idx)} disabled={disabled} className="h-7 w-7 p-0 rounded-md text-destructive hover:text-destructive hover:bg-destructive/10" title="Delete row">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };
  const manualRowsCard = renderDashedGroup(manualItems, manualIdxMap, { tone: "manual", listAttr: "data-row-list-new", heading: "New (unsaved)" });
  const aiRowsCard = renderDashedGroup(aiItems, aiIdxMap, { tone: "ai", listAttr: "data-row-list-ai", heading: "AI drafted" });

  return (
    <div className="space-y-3" ref={rootRef} data-testid="row-list-shell">
      {showEmptyCard ? (
        <div className="rounded-xl border border-dashed bg-muted/20 px-5 py-8 text-center">
          <p className="text-xs text-muted-foreground italic">{emptyMessage}</p>
        </div>
      ) : null}
      {/* Main solid card — existing (id) rows only (+ the optional draft card). Manual
          and AI rows live in their own dashed cards below. When there are ONLY dashed
          rows we skip this card entirely so they don't render as solid boxes. */}
      {(showDraftCard || hasExistingRows) && (
        // Solid card surface (matches the modal's `bg-card` chrome). The
        // earlier translucent `bg-muted/20` was reading as a transparent
        // wash over the modal apron — we want a real card here.
        <div data-row-list-existing className="rounded-xl border bg-card overflow-hidden divide-y">
          {showDraftCard && (
            <div
              className={`group relative flex items-start gap-4 px-5 py-4 ${
                separatorAfterPrepended ? "border-b-2 border-border/60" : ""
              }`}
            >
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums mt-0.5">
                +
              </div>
              <div className="flex-1 min-w-0">
                {renderRow(draft as T, -1, updateDraft)}
              </div>
              {/* No order/delete controls for the draft card — it's never
                  in `items` so reordering doesn't apply, and it's reset
                  via `draftResetSignal` rather than deleted. */}
              <div className="w-7 shrink-0" />
            </div>
          )}
          {hasExistingRows &&
            visibleItems.map((item, sliceIdx) => {
              const idx = visibleIdxMap[sliceIdx];
              const key = getKey ? getKey(item, idx) : defaultRowKey(item, idx);
              const isDeleted = !!(item as { _deleted?: boolean })._deleted;
              const rowErrors = isDeleted ? null : errorsFor(item);
              return (
                <div
                  key={key}
                  // `isolate`: scope the row's internal z-10 overlay / z-20 buttons to
                  // this row so they never tie with the card's sticky header (z-20) and
                  // paint over it when scrolled underneath.
                  className={`group relative isolate flex items-start gap-4 px-5 py-4${isDeleted ? " opacity-50" : ""}${rowErrors ? " ring-1 ring-inset ring-destructive/50" : ""}`}
                >
                  {/* Muted overlay for soft-deleted rows */}
                  {isDeleted && (
                    <div className="pointer-events-none absolute inset-0 rounded bg-black/40 z-10" />
                  )}
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums mt-0.5">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    {/* Suppress edit controls for deleted rows */}
                    {!isDeleted && (
                      <FieldErrorProvider errors={rowErrors ?? {}}>
                        {renderRow(item, idx, (next) => replaceAt(idx, next))}
                      </FieldErrorProvider>
                    )}
                  </div>
                  <div className="flex flex-col items-center gap-0.5 shrink-0 relative z-20">
                    {isDeleted ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => restore(idx)}
                        disabled={disabled}
                        className="h-7 px-2 rounded-md text-xs"
                      >
                        Restore
                      </Button>
                    ) : (
                      <>
                        {showOrderControls && (
                          <div className="opacity-50 group-hover:opacity-100 transition-opacity flex flex-col items-center gap-0.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => move(idx, "up")}
                              disabled={disabled || idx === 0}
                              className="h-7 w-7 p-0 rounded-md"
                              title="Move up"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => move(idx, "down")}
                              disabled={disabled || idx === items.length - 1}
                              className="h-7 w-7 p-0 rounded-md"
                              title="Move down"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                        <div className="opacity-50 group-hover:opacity-100 transition-opacity">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => remove(idx)}
                            disabled={disabled}
                            className="h-7 w-7 p-0 rounded-md text-destructive hover:text-destructive hover:bg-destructive/10"
                            title="Delete row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          {paginate && (
            <div className="flex items-center justify-between gap-3 border-t bg-muted/30 px-5 py-2.5 text-[11px]">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || disabled}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                Prev
              </button>
              <span className="text-muted-foreground tabular-nums">
                Page {page} of {totalPages}
                <span className="ml-2 text-muted-foreground/60">· {items.length} total</span>
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || disabled}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
      {manualRowsCard}
      {aiRowsCard}
      {onAddRow && !hideInternalAdd && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...items, onAddRow()])}
          disabled={disabled}
          className="gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" />
          {addLabel}
        </Button>
      )}
    </div>
  );
}
