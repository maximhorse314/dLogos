"use client";

import React from "react";
import { z } from "zod";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLayoutCard } from "@/components/admin/ui/shared/PageLayoutCard";
import { LayoutGroup } from "@/components/admin/ui/shared/PageLayoutEditor";
import { ProfileViewOverridePicker } from "@/components/admin/ui/shared/ProfileViewOverridePicker";
import type { ReviewProps } from "@/components/admin/manage/types";
import {
  buildSpeakerLayoutRows,
  speakerSectionLabel,
  speakerSectionHasHeading,
  resetSpeakerSectionOrder,
  resetSpeakerSectionVisibility,
  resetSpeakerSectionTitles,
  type SpeakerLayoutSection,
} from "@/lib/profile/sections";

// Single-item: items[0] holds `{ sections, view_override }`. Saved via one
// shallow merge (speaker_page_layout SeedSection) into profiles.page_config —
// the SAME write the Admin Hub's Overview "Display" control uses (POST
// /api/v2/admin/manage, section_id speaker_page_layout), so there is one place
// this field is ever written from. No hidden/hero/pledge/boost — see
// docs/tech-debt.md "Speaker page has no whole-page hide toggle" (the ISR
// speaker page can't SSR-bypass a hide check for admins).
export type SpeakerLayoutItem = {
  sections: SpeakerLayoutSection[];
  /** null = auto (node_type / follower-count logic decides). See
   *  lib/profile/viewOverride.ts. */
  view_override: "speaker" | "fan" | null;
};

// Lenient gate schema (layout is always structurally valid).
export const SpeakerLayoutReviewSchema = z
  .object({
    sections: z.array(
      z.object({
        id: z.string(),
        visible: z.boolean(),
        order: z.number(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
      }),
    ),
    view_override: z.enum(["speaker", "fan"]).nullable(),
  })
  .passthrough();

const EMPTY: SpeakerLayoutItem = {
  sections: buildSpeakerLayoutRows(undefined),
  view_override: null,
};

export function SpeakerLayoutReview(props: ReviewProps<SpeakerLayoutItem>) {
  const value = (props.items[0] ?? EMPTY) as SpeakerLayoutItem;
  const set = (next: Partial<SpeakerLayoutItem>) => props.onChange([{ ...value, ...next }]);

  const sections = [...(value.sections ?? [])].sort((a, b) => a.order - b.order);
  // Re-base order to array position after a reorder/visibility/heading change.
  const setSections = (rows: SpeakerLayoutSection[]) =>
    set({ sections: rows.map((r, i) => ({ ...r, order: i })) });
  const toggleSection = (id: string, visible: boolean) =>
    setSections(sections.map((s) => (s.id === id ? { ...s, visible } : s)));
  const setTitle = (id: string, title: string | null) =>
    setSections(sections.map((s) => (s.id === id ? { ...s, title: title ?? undefined } : s)));
  const setSubtitle = (id: string, subtitle: string | null) =>
    setSections(sections.map((s) => (s.id === id ? { ...s, subtitle: subtitle ?? undefined } : s)));

  return (
    <PageLayoutCard<SpeakerLayoutSection>
      rows={sections}
      disabled={props.disabled}
      labelFor={(r) => speakerSectionLabel(r.id)}
      titleOf={(r) => r.title}
      subtitleOf={(r) => r.subtitle}
      titlePlaceholderOf={(r) => speakerSectionLabel(r.id)}
      headingEditableOf={(r) => speakerSectionHasHeading(r.id)}
      onReorder={setSections}
      onToggle={toggleSection}
      onTitleChange={setTitle}
      onSubtitleChange={setSubtitle}
      sectionsTitle="Sections"
      sectionsHint="Drag the handle to reorder how these sections appear down the page."
      extraSlot={
        <LayoutGroup title="Display" hint="Force this profile's URL to always show the speaker page or the fan page, regardless of follower count.">
          <ProfileViewOverridePicker
            value={value.view_override}
            onChange={(v) => set({ view_override: v })}
            disabled={props.disabled}
          />
        </LayoutGroup>
      }
    />
  );
}

// ── Footer reset actions for the speaker Page Layout section card ──
const RESET_BTN = "gap-1.5 h-7 text-xs";

export function SpeakerLayoutResetActions({
  items,
  onChange,
  disabled,
}: {
  items: SpeakerLayoutItem[];
  onChange: (next: SpeakerLayoutItem[]) => void;
  disabled?: boolean;
}) {
  const item = items[0];
  if (!item) return null;
  const apply = (sections: SpeakerLayoutSection[]) =>
    onChange([{ ...item, sections: sections.map((s, i) => ({ ...s, order: i })) }]);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={RESET_BTN}
        onClick={() => apply(resetSpeakerSectionOrder(item.sections))}
      >
        <RotateCcw className="w-3 h-3" /> Reset order
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={RESET_BTN}
        onClick={() => apply(resetSpeakerSectionVisibility(item.sections))}
      >
        <RotateCcw className="w-3 h-3" /> Reset visibility
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={RESET_BTN}
        onClick={() => apply(resetSpeakerSectionTitles(item.sections))}
      >
        <RotateCcw className="w-3 h-3" /> Reset titles
      </Button>
    </>
  );
}
