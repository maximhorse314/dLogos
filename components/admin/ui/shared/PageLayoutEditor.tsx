"use client";
// components/admin/ui/shared/PageLayoutEditor.tsx
//
// Shared page-layout primitive used by BOTH the nomination Page-Layout card and
// the podcast layout section, so the two read and behave identically: a hide-page
// toggle, an optional pinned-widgets slot, a drag-to-reorder + per-section
// visibility list (framer-motion), and an optional extras slot. Surface-specific
// controls (nomination's pinned hero widgets + carousel speed; podcast's hero
// stats, activity speed, pledge/boost) are passed in as slots, built from the
// SAME exported row/group helpers so the chrome matches. The primitive is purely
// presentational — order/visibility/merge semantics live in each surface's pure
// helpers (pageLayout.ts / lib/podcast/sections.ts).

import React from "react";
import { GripVertical, Pencil } from "lucide-react";
import { Reorder, useDragControls } from "framer-motion";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { EditableHeading } from "@/components/admin/manage/ManageModal/EditableHeading";

// The minimal row shape the editor needs. Surfaces pass richer rows (with order /
// title overrides); the editor only reads id + visible and reports reordered rows.
export interface LayoutEditorRow {
  id: string;
  visible: boolean;
}

// Section group with a label + hint — exported so slot content matches the chrome.
export function LayoutGroup({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div className="space-y-0.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
        {hint && <p className="text-[11px] text-muted-foreground/60">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

// A labelled visibility/setting toggle row — the standard option-card chrome.
// Exported so surface slots (hero stats, pledge/boost) match the section rows.
export function LayoutToggleRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Label className="flex items-center justify-between gap-3 min-h-12 rounded-lg border bg-card px-3.5 py-2.5 text-sm font-normal cursor-pointer">
      <span className="flex-1 min-w-0 truncate">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={`Toggle ${label}`} />
    </Label>
  );
}

// One draggable row: drag is isolated to the grip handle so the visibility Switch
// stays clickable. `header` is the row's main line (a plain label, or an editable
// title); `subRow` is an optional second line (the editable subtitle).
function ReorderableRow<R extends LayoutEditorRow>({
  row,
  label,
  header,
  subRow,
  disabled,
  onToggle,
}: {
  row: R;
  label: string;
  header: React.ReactNode;
  subRow?: React.ReactNode;
  disabled?: boolean;
  onToggle: (id: string, visible: boolean) => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={row} dragListener={false} dragControls={controls} className="list-none">
      <div className="rounded-lg border bg-card px-3.5 py-2.5">
        <div className="flex items-center gap-3 min-h-12">
          <button
            type="button"
            aria-label={`Drag to reorder ${label}`}
            onPointerDown={(e) => {
              if (disabled) return;
              controls.start(e);
            }}
            disabled={disabled}
            className="cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <div className={`flex-1 min-w-0 ${row.visible ? "" : "opacity-50"}`}>{header}</div>
          <Switch
            checked={row.visible}
            onCheckedChange={(v) => onToggle(row.id, v)}
            disabled={disabled}
            aria-label={`Toggle ${label} visibility`}
          />
        </div>
        {subRow && <div className="mt-1 pl-7 pr-1">{subRow}</div>}
      </div>
    </Reorder.Item>
  );
}

export interface PageLayoutEditorProps<R extends LayoutEditorRow> {
  /** The reorderable rows, already in display order. */
  rows: R[];
  /** Display label for a row (the surface resolves overrides/manifest labels). */
  labelFor: (row: R) => string;
  /** Called with the rows in their NEW order after a drag (surface re-bases/merges). */
  onReorder: (rows: R[]) => void;
  onToggle: (id: string, visible: boolean) => void;
  disabled?: boolean;
  /** Omit both `hidden` and `onHiddenChange` to suppress the whole-page hide
   *  toggle entirely (e.g. the speaker page is ISR and can't SSR-bypass a
   *  hide-for-visitors check for admins — see docs/tech-debt.md). */
  hidden?: boolean;
  onHiddenChange?: (hidden: boolean) => void;
  hidePageHint?: string;
  sectionsTitle?: string;
  sectionsHint?: string;
  /** Rendered above the reorderable list (e.g. podcast hero stats; nomination pinned widgets). */
  pinnedSlot?: React.ReactNode;
  /** Rendered below the list (e.g. podcast pledge / boost). */
  extraSlot?: React.ReactNode;
  /** Opt-in: make each row's heading + subtitle editable inline (podcast). The
   *  label resolved by `labelFor` is the placeholder; `titleOf`/`subtitleOf` read
   *  the current override off the row. */
  editableHeadings?: boolean | ((row: R) => boolean);
  titleOf?: (row: R) => string | undefined;
  subtitleOf?: (row: R) => string | undefined;
  onTitleChange?: (id: string, value: string | null) => void;
  onSubtitleChange?: (id: string, value: string | null) => void;
  /** Placeholder for the title input when expanded (defaults to labelFor). */
  titlePlaceholderOf?: (row: R) => string;
  /** Placeholder for the subtitle input when expanded (defaults to "Add a subtitle…"). */
  subtitlePlaceholderOf?: (row: R) => string;
}

export function PageLayoutEditor<R extends LayoutEditorRow>({
  rows,
  labelFor,
  onReorder,
  onToggle,
  disabled,
  hidden,
  onHiddenChange,
  hidePageHint = "Visitors see a 404. Admins still see the page.",
  sectionsTitle = "Page sections",
  sectionsHint = "Drag the handle to reorder how these sections appear down the page.",
  pinnedSlot,
  extraSlot,
  editableHeadings,
  titleOf,
  subtitleOf,
  onTitleChange,
  onSubtitleChange,
  titlePlaceholderOf,
  subtitlePlaceholderOf,
}: PageLayoutEditorProps<R>) {
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const toggleExpand = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  return (
    <div className="space-y-6">
      {/* Hide-page toggle — omitted when the surface doesn't supply onHiddenChange */}
      {onHiddenChange && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3">
          <div>
            <p className="text-sm font-medium">Hide this page</p>
            <p className="text-xs text-muted-foreground">{hidePageHint}</p>
          </div>
          <Switch checked={!!hidden} onCheckedChange={onHiddenChange} disabled={disabled} aria-label="Hide this page" />
        </div>
      )}

      {/* Hero / top-of-page slot (hero stats on podcast; pinned widgets on nomination)
          — rendered ABOVE the movable sections. */}
      {pinnedSlot}

      {/* Reorderable sections */}
      <LayoutGroup title={sectionsTitle} hint={sectionsHint}>
        <Reorder.Group axis="y" values={rows} onReorder={onReorder} className="space-y-1.5">
          {rows.map((row) => {
            const label = labelFor(row);
            const isExpanded = expanded.has(row.id);
            const pencilBtn = (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0 shrink-0"
                title="Edit heading"
                aria-label="Edit heading"
                onClick={() => toggleExpand(row.id)}
                disabled={disabled}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            );
            const canEditHeading =
              typeof editableHeadings === "function" ? editableHeadings(row) : Boolean(editableHeadings);
            const header = canEditHeading ? (
              isExpanded ? (
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <EditableHeading
                    value={titleOf?.(row)}
                    placeholder={titlePlaceholderOf?.(row) ?? label}
                    onChange={(v) => onTitleChange?.(row.id, v)}
                    disabled={disabled}
                  />
                  {pencilBtn}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <span className={`block truncate text-sm ${row.visible ? "" : "line-through"}`}>{label}</span>
                  {pencilBtn}
                </div>
              )
            ) : (
              <span className={`block truncate text-sm ${row.visible ? "" : "line-through"}`}>{label}</span>
            );
            const subRow = canEditHeading && isExpanded ? (
              <EditableHeading
                multiline
                value={subtitleOf?.(row)}
                placeholder={subtitlePlaceholderOf?.(row) ?? "Add a subtitle…"}
                onChange={(v) => onSubtitleChange?.(row.id, v)}
                disabled={disabled}
              />
            ) : undefined;
            return (
              <ReorderableRow
                key={row.id}
                row={row}
                label={label}
                header={header}
                subRow={subRow}
                disabled={disabled}
                onToggle={onToggle}
              />
            );
          })}
        </Reorder.Group>
      </LayoutGroup>

      {extraSlot}
    </div>
  );
}
