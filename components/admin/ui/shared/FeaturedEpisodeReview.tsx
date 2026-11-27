'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReviewProps } from '@/components/admin/manage/types';
import { FeaturedEpisodePicker, GenerateBreakdownButton } from '@/components/admin/manage/setups/FeaturedEpisodePicker';
import { BREAKDOWN_LISTS, FeaturedBreakdownEditor } from './FeaturedBreakdownEditor';
import type { FeaturedBreakdownDraft, FeaturedEpisodeDraft } from '@/schemas/featuredEpisode';

const EMPTY: FeaturedEpisodeDraft = { episodes: [], breakdowns: [] };

// With one pick (the cap today) the section footer carries its Add buttons and its
// Generate button; with several, each pick keeps its own in the body.
const soloPick = (value: FeaturedEpisodeDraft) => (value.episodes.length === 1 ? value.episodes[0] : null);

const withBreakdown = (value: FeaturedEpisodeDraft, id: string, next: FeaturedBreakdownDraft): FeaturedEpisodeDraft => ({
  ...value,
  breakdowns: (value.breakdowns ?? []).map((b) => (b.id === id ? { ...next, edited: true } : b)),
});

/**
 * `featured_episode` in Manage: the featured set as ONE item (so a save states the
 * final set), edited through the shared picker with each pick's breakdown state and a
 * Generate button, and under it each pick's breakdown to edit. An edited breakdown is
 * marked `edited` — only those are written. A pick made in this session has no
 * breakdown loaded yet, so it becomes editable after the save.
 */
export function FeaturedEpisodeReview(props: ReviewProps<FeaturedEpisodeDraft>) {
  const value = props.items[0] ?? EMPTY;
  const breakdowns = value.breakdowns ?? [];
  const podcastId = typeof props.context?.podcast_id === 'string' ? props.context.podcast_id : '';
  const podcastSlug = typeof props.context?.podcast_slug === 'string' ? props.context.podcast_slug : undefined;
  const solo = !!soloPick(value);
  return (
    <div className="space-y-6">
      <FeaturedEpisodePicker
        podcastId={podcastId}
        podcastSlug={podcastSlug}
        picks={value.episodes}
        onChange={(episodes) => props.onChange([{ ...value, episodes }])}
        disabled={props.disabled}
        breakdownControls={solo ? 'status' : 'generate'}
      />
      {value.episodes.map((pick) => {
        const row = breakdowns.find((b) => b.id === pick.id);
        return (
          <div key={pick.id} className="space-y-4 border-t pt-5">
            <p className="text-sm font-semibold">
              Breakdown
              {!solo && <span className="font-normal text-muted-foreground"> · {pick.title}</span>}
            </p>
            {row ? (
              <FeaturedBreakdownEditor
                row={row}
                onChange={(next) => props.onChange([withBreakdown(value, pick.id, next)])}
                disabled={props.disabled}
                hideAdd={solo}
              />
            ) : (
              <p className="text-xs text-muted-foreground">Save to edit this episode’s breakdown here.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

type FooterProps = { items: FeaturedEpisodeDraft[]; onChange: (next: FeaturedEpisodeDraft[]) => void; disabled?: boolean };

/** Footer, left: Add takeaway / chapter / claim to the featured episode's breakdown. */
export function FeaturedBreakdownAddActions({ items, onChange, disabled }: FooterProps) {
  const value = items[0] ?? EMPTY;
  const pick = soloPick(value);
  const row = pick && value.breakdowns?.find((b) => b.id === pick.id);
  if (!pick || !row) return null;
  return (
    <>
      {(Object.keys(BREAKDOWN_LISTS) as (keyof typeof BREAKDOWN_LISTS)[]).map((list) => (
        <Button
          key={list}
          variant="outline"
          size="sm"
          onClick={() => onChange([withBreakdown(value, pick.id, { ...row, [list]: [...row[list], BREAKDOWN_LISTS[list].blank()] })])}
          disabled={disabled}
          className="gap-1.5 h-7 text-xs"
        >
          <Plus className="w-3 h-3" />
          {BREAKDOWN_LISTS[list].label}
        </Button>
      ))}
    </>
  );
}

/** Footer, right: the featured episode's Generate / Regenerate breakdown. */
export function FeaturedBreakdownGenerateAction({ items, disabled }: FooterProps) {
  const pick = soloPick(items[0] ?? EMPTY);
  return pick ? <GenerateBreakdownButton episodeId={pick.id} disabled={disabled} /> : null;
}
