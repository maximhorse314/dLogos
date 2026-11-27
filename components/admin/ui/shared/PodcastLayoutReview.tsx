'use client';

import React from 'react';
import { z } from 'zod';
import { RotateCcw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { PageLayoutCard } from '@/components/admin/ui/shared/PageLayoutCard';
import {
  LayoutGroup,
  LayoutToggleRow,
} from '@/components/admin/ui/shared/PageLayoutEditor';
import type { ReviewProps } from '@/components/admin/manage/types';
import {
  buildPodcastLayoutRows,
  podcastSectionHasHeading,
  podcastSectionLabel,
  resetPodcastSectionOrder,
  resetPodcastSectionVisibility,
  resetPodcastSectionTitles,
  type PodcastLayoutSection,
} from '@/lib/podcast/sections';

// Single-item: items[0] holds the full page_config LAYOUT slice. Saved via one
// shallow merge (page_layout SeedSection) — owns hidden / sections / hero /
// pledge_enabled / boost_enabled; other page_config keys are untouched. Renders the
// shared PageLayoutEditor primitive (same drag-reorder + hide-page + visibility as
// the nomination layout card) plus the podcast-only hero/pledge/boost extras.
export type PodcastLayoutItem = {
  hidden: boolean;
  sections: PodcastLayoutSection[];
  hero: Record<string, unknown>;
  pledge_enabled: boolean;
  /** The show stored its own pledging switch (else it follows the global default). */
  pledge_enabled_set?: boolean;
  /** `pledge_enabled` as loaded, so a save can tell a changed toggle from an untouched one. */
  pledge_enabled_loaded?: boolean;
  boost_enabled: boolean;
};

// Lenient gate schema (layout is always structurally valid).
export const PodcastLayoutReviewSchema = z
  .object({
    hidden: z.boolean(),
    sections: z.array(
      z.object({
        id: z.string(),
        visible: z.boolean(),
        order: z.number(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
      }),
    ),
    hero: z.record(z.unknown()),
    pledge_enabled: z.boolean(),
    boost_enabled: z.boolean(),
  })
  .passthrough();

const HERO_STATS: { key: string; label: string }[] = [
  { key: 'show_stat_nominations', label: 'Guest nominations' },
  { key: 'show_stat_votes', label: 'Total votes' },
  { key: 'show_stat_questions', label: 'Questions asked' },
  { key: 'show_stat_fans', label: 'Active fans' },
];

const EMPTY: PodcastLayoutItem = {
  hidden: false,
  sections: buildPodcastLayoutRows(undefined),
  hero: {},
  pledge_enabled: false,
  // Boost is on unless turned off (`boostEnabledFor`), so an empty config reads on.
  boost_enabled: true,
};

export function PodcastLayoutReview(props: ReviewProps<PodcastLayoutItem>) {
  const value = (props.items[0] ?? EMPTY) as PodcastLayoutItem;
  const set = (next: Partial<PodcastLayoutItem>) => props.onChange([{ ...value, ...next }]);

  const heroBool = (key: string) => (value.hero?.[key] as boolean | undefined) !== false; // default ON
  const setHero = (key: string, v: unknown) => set({ hero: { ...(value.hero ?? {}), [key]: v } });

  const sections = [...(value.sections ?? [])].sort((a, b) => a.order - b.order);
  // Re-base order to array position after a reorder/visibility/heading change.
  const setSections = (rows: PodcastLayoutSection[]) =>
    set({ sections: rows.map((r, i) => ({ ...r, order: i })) });
  const toggleSection = (id: string, visible: boolean) =>
    setSections(sections.map((s) => (s.id === id ? { ...s, visible } : s)));
  const setTitle = (id: string, title: string | null) =>
    setSections(sections.map((s) => (s.id === id ? { ...s, title: title ?? undefined } : s)));
  const setSubtitle = (id: string, subtitle: string | null) =>
    setSections(sections.map((s) => (s.id === id ? { ...s, subtitle: subtitle ?? undefined } : s)));

  const speed = (value.hero?.activity_feed_speed as number | undefined) ?? 30;

  return (
    <PageLayoutCard<PodcastLayoutSection>
      rows={sections}
      hidden={value.hidden}
      onHiddenChange={(h) => set({ hidden: h })}
      disabled={props.disabled}
      labelFor={(r) => podcastSectionLabel(r.id)}
      titleOf={(r) => r.title}
      subtitleOf={(r) => r.subtitle}
      titlePlaceholderOf={(r) => podcastSectionLabel(r.id)}
      headingEditableOf={(r) => podcastSectionHasHeading(r.id)}
      onReorder={setSections}
      onToggle={toggleSection}
      onTitleChange={setTitle}
      onSubtitleChange={setSubtitle}
      hidePageHint="Visitors see a 404. Admins still see the page."
      sectionsTitle="Sections"
      sectionsHint="Drag the handle to reorder how these sections appear down the page."
      // Hero stats + activity speed sit ABOVE the movable sections (parity with the
      // nomination "Hero & top of page" group).
      pinnedSlot={
        <LayoutGroup title="Hero & top of page" hint="Show or hide each headline stat; set the activity-feed speed.">
          <div className="space-y-1.5">
            {HERO_STATS.map((st) => (
              <LayoutToggleRow
                key={st.key}
                label={st.label}
                checked={heroBool(st.key)}
                onChange={(v) => setHero(st.key, v)}
                disabled={props.disabled}
              />
            ))}
            <div className="flex items-center justify-between gap-3 min-h-12 rounded-lg border bg-card px-3.5 py-2.5">
              <LabeledField label="Activity feed speed (px/s)" className="flex-1">
                <Input
                  type="number"
                  min={5}
                  max={200}
                  value={speed}
                  onChange={(e) =>
                    setHero('activity_feed_speed', Math.max(5, Math.min(200, Number(e.target.value) || 30)))
                  }
                  disabled={props.disabled}
                  className="h-8 w-28 text-sm"
                />
              </LabeledField>
            </div>
          </div>
        </LayoutGroup>
      }
      extraSlot={
        <LayoutGroup title="Funding">
          <div className="space-y-1.5">
            <LayoutToggleRow label="Enable pledges" checked={value.pledge_enabled} onChange={(v) => set({ pledge_enabled: v })} disabled={props.disabled} />
            {value.pledge_enabled_set === false && value.pledge_enabled === value.pledge_enabled_loaded && (
              <p className="text-xs text-muted-foreground">
                Not set for this show, so it follows the global default in /admin → Pledges → Settings.
              </p>
            )}
            <LayoutToggleRow label="Enable boosting" checked={value.boost_enabled} onChange={(v) => set({ boost_enabled: v })} disabled={props.disabled} />
          </div>
        </LayoutGroup>
      }
    />
  );
}

// ── Footer reset actions for the podcast Page Layout section card ──
// Rendered in the SectionCardReview addActions footer (via review.FooterActions)
// so resets sit in the muted footer bar, consistent with other section cards.
const RESET_BTN = 'gap-1.5 h-7 text-xs';

export function PodcastLayoutResetActions({
  items,
  onChange,
  disabled,
}: {
  items: PodcastLayoutItem[];
  onChange: (next: PodcastLayoutItem[]) => void;
  disabled?: boolean;
}) {
  const item = items[0];
  if (!item) return null;
  const apply = (sections: PodcastLayoutSection[]) =>
    onChange([{ ...item, sections: sections.map((s, i) => ({ ...s, order: i })) }]);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={RESET_BTN}
        onClick={() => apply(resetPodcastSectionOrder(item.sections))}
      >
        <RotateCcw className="w-3 h-3" /> Reset order
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={RESET_BTN}
        onClick={() => apply(resetPodcastSectionVisibility(item.sections))}
      >
        <RotateCcw className="w-3 h-3" /> Reset visibility
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        className={RESET_BTN}
        onClick={() => apply(resetPodcastSectionTitles(item.sections))}
      >
        <RotateCcw className="w-3 h-3" /> Reset titles
      </Button>
    </>
  );
}
