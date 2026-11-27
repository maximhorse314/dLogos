"use client";
// components/admin/ui/shared/PageLayoutCard.tsx
//
// Shared, surface-parameterized page-layout card. A plain bordered card wrapper
// around `PageLayoutEditor` (editableHeadings always on), plus an optional
// pinnedSlot (rendered above the reorderable list), an optional extraSlot (rendered
// below the list), and error rendering. Pure renderer — no storage logic; all
// on* callbacks are supplied by the surface-specific adapter (Tasks 8 & 9).
//
// Reset controls are NOT rendered here — they live in each surface's section-card
// footer (SectionCardReview addActions), matching the pattern of other section cards.

import React from "react";
import { PageLayoutEditor } from "@/components/admin/ui/shared/PageLayoutEditor";

export interface PageLayoutCardProps<R extends { id: string; visible: boolean }> {
  rows: R[];
  /** Omit both `hidden` and `onHiddenChange` to suppress the whole-page hide
   *  toggle (see PageLayoutEditor). */
  hidden?: boolean;
  disabled?: boolean;
  errors?: string[];
  labelFor: (row: R) => string;
  titleOf?: (row: R) => string | undefined;
  subtitleOf?: (row: R) => string | undefined;
  titlePlaceholderOf?: (row: R) => string;
  subtitlePlaceholderOf?: (row: R) => string;
  /** Rows whose section renders no heading get no title fields. Default: every row. */
  headingEditableOf?: (row: R) => boolean;
  onReorder: (rows: R[]) => void;
  onToggle: (id: string, visible: boolean) => void;
  onTitleChange: (id: string, value: string | null) => void;
  onSubtitleChange: (id: string, value: string | null) => void;
  onHiddenChange?: (hidden: boolean) => void;
  sectionsTitle?: string;
  sectionsHint?: string;
  hidePageHint?: string;
  /** Rendered above the reorderable list (e.g. nomination pinned rows + custom_title; podcast hero stats). */
  pinnedSlot?: React.ReactNode;
  /** Rendered below the reorderable list (e.g. podcast funding — pledge/boost). */
  extraSlot?: React.ReactNode;
}

export function PageLayoutCard<R extends { id: string; visible: boolean }>({
  rows,
  hidden,
  disabled,
  errors,
  labelFor,
  titleOf,
  subtitleOf,
  titlePlaceholderOf,
  subtitlePlaceholderOf,
  headingEditableOf,
  onReorder,
  onToggle,
  onTitleChange,
  onSubtitleChange,
  onHiddenChange,
  sectionsTitle,
  sectionsHint,
  hidePageHint,
  pinnedSlot,
  extraSlot,
}: PageLayoutCardProps<R>) {
  return (
    <div className="rounded-xl border bg-card">
      <div className="p-6">
        <PageLayoutEditor<R>
          rows={rows}
          labelFor={labelFor}
          onReorder={onReorder}
          onToggle={onToggle}
          disabled={disabled}
          hidden={hidden}
          onHiddenChange={onHiddenChange}
          editableHeadings={headingEditableOf ?? true}
          titleOf={titleOf}
          subtitleOf={subtitleOf}
          titlePlaceholderOf={titlePlaceholderOf}
          subtitlePlaceholderOf={subtitlePlaceholderOf}
          onTitleChange={onTitleChange}
          onSubtitleChange={onSubtitleChange}
          sectionsTitle={sectionsTitle}
          sectionsHint={sectionsHint}
          hidePageHint={hidePageHint}
          pinnedSlot={pinnedSlot}
          extraSlot={extraSlot}
        />
      </div>
      {errors && errors.length > 0 && (
        <div className="border-t px-6 py-4 space-y-1">
          {errors.map((err, i) => (
            <p key={i} className="text-xs text-destructive">
              {err}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
