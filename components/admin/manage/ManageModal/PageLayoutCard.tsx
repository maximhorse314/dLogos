"use client";
// components/admin/manage/ManageModal/PageLayoutCard.tsx
//
// Nomination Page-Layout card. A thin shell over the shared `PageLayoutCard`
// primitive (drag-reorder + hide-page + visibility + editableHeadings) — this
// card supplies the nomination-specific pieces: the pinned hero-widget slot (with
// the activity-feed carousel-speed sub-row), the reset buttons, and the label /
// placeholder resolvers (current draft title override → default heading → manifest
// label). The podcast layout section renders the SAME shared primitive.

import React from "react";
// Named alias avoids a collision with this file's own exported PageLayoutCard.
import { PageLayoutCard as SharedPageLayoutCard } from "@/components/admin/ui/shared/PageLayoutCard";
import {
  LayoutGroup,
  LayoutToggleRow,
} from "@/components/admin/ui/shared/PageLayoutEditor";
import {
  SECTION_LABELS,
  NOMINATION_SECTION_MANIFEST,
  type NominationPageSection,
  type NominationSectionId,
} from "@/lib/nomination/sections";
import { applyReorder } from "./pageLayout";

const HIDDEN_FROM_LAYOUT = NOMINATION_SECTION_MANIFEST
  .filter((e) => e.hiddenFromLayout)
  .map((e) => e.id);

const PINNED = NOMINATION_SECTION_MANIFEST
  .filter((e) => e.pinned)
  .map((e) => e.id);

const MANIFEST_BY_ID = new Map(
  NOMINATION_SECTION_MANIFEST.map((e) => [e.id, e]),
);

// Display name = current (draft) title override → default heading → manifest
// label. Rows come from pageConfigDraft, so a local-unsaved rename shows here too.
function displayLabel(s: NominationPageSection): string {
  const override = (s as { title?: string }).title?.trim();
  if (override) return override;
  const entry = MANIFEST_BY_ID.get(s.id);
  return entry?.defaultTitle ?? SECTION_LABELS[s.id] ?? s.id;
}

function titlePlaceholderFor(s: NominationPageSection): string {
  const entry = MANIFEST_BY_ID.get(s.id);
  return entry?.defaultTitle ?? SECTION_LABELS[s.id] ?? s.id;
}

function subtitlePlaceholderFor(s: NominationPageSection): string {
  const entry = MANIFEST_BY_ID.get(s.id);
  return entry?.defaultSubtitle ?? "Add a subtitle…";
}

export interface PageLayoutCardProps {
  rows: NominationPageSection[];
  hidden: boolean;
  activitySpeed: number;
  disabled?: boolean;
  onToggle: (id: NominationPageSection["id"], visible: boolean) => void;
  /** Called with the full, re-ordered+re-based row set after a drag. */
  onReorder: (rows: NominationPageSection[]) => void;
  onHiddenChange: (hidden: boolean) => void;
  onActivitySpeedChange: (n: number) => void;
  /** Called when the admin edits a section title. `id` is the page_config section id. */
  onTitleChange: (id: NominationSectionId, value: string | null) => void;
  /** Called when the admin edits a section subtitle. `id` is the page_config section id. */
  onSubtitleChange: (id: NominationSectionId, value: string | null) => void;
}

// Activity-feed carousel speed — same option-card styling as the other rows, just
// with a number input instead of a switch. Not movable.
function CarouselSpeedRow({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 min-h-12 rounded-lg border bg-card px-3.5 py-2.5">
      <span className="flex-1 min-w-0 truncate text-sm">Carousel speed (px/s)</span>
      <input
        type="number"
        min={5}
        max={200}
        step={5}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Math.max(5, Math.min(200, Number(e.target.value))))}
        aria-label="Carousel speed"
        className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm text-right"
      />
    </div>
  );
}

export function PageLayoutCard({
  rows,
  hidden,
  activitySpeed,
  disabled,
  onToggle,
  onReorder,
  onHiddenChange,
  onActivitySpeedChange,
  onTitleChange,
  onSubtitleChange,
}: PageLayoutCardProps) {
  const shown = rows.filter((s) => !HIDDEN_FROM_LAYOUT.includes(s.id));
  const pinnedRows = shown.filter((s) => PINNED.includes(s.id));
  const reorderable = shown.filter((s) => !PINNED.includes(s.id));

  return (
    <SharedPageLayoutCard<NominationPageSection>
      rows={reorderable}
      hidden={hidden}
      disabled={disabled}
      labelFor={displayLabel}
      titleOf={(r) => (r as { title?: string }).title}
      subtitleOf={(r) => (r as { subtitle?: string }).subtitle}
      titlePlaceholderOf={titlePlaceholderFor}
      subtitlePlaceholderOf={subtitlePlaceholderFor}
      onReorder={(next) => onReorder(applyReorder(rows, next))}
      onToggle={(id, v) => onToggle(id as NominationPageSection["id"], v)}
      onTitleChange={(id, v) => onTitleChange(id as NominationSectionId, v)}
      onSubtitleChange={(id, v) => onSubtitleChange(id as NominationSectionId, v)}
      onHiddenChange={onHiddenChange}
      sectionsTitle="Page body"
      sectionsHint="Drag the handle to reorder how these sections appear down the page."
      pinnedSlot={
        <LayoutGroup title="Hero & top of page" hint="Fixed at the top — show or hide, but order can't change.">
          <div className="space-y-1.5">
            {pinnedRows.map((section) => (
              <React.Fragment key={section.id}>
                <LayoutToggleRow
                  label={displayLabel(section)}
                  checked={section.visible}
                  onChange={(v) => onToggle(section.id, v)}
                  disabled={disabled}
                />
                {section.id === "activity_chiron" && section.visible && (
                  <CarouselSpeedRow value={activitySpeed} disabled={disabled} onChange={onActivitySpeedChange} />
                )}
              </React.Fragment>
            ))}
          </div>
        </LayoutGroup>
      }
    />
  );
}
