'use client';

import React, { useEffect } from 'react';
import { useAccessToken } from '@/hooks/useAccessToken';
import type { FeaturedEpisodePick } from '@/schemas/featuredEpisode';
import { fetchFeaturedForEdit } from '@/utils/admin/featuredEpisodeApi';
import { FeaturedEpisodePicker } from './FeaturedEpisodePicker';
import type { SetupComponentProps } from '../types';

/** The seed flow keeps the picks as JSON in the section's string inputs. */
export function readPicks(inputs: Record<string, string>): FeaturedEpisodePick[] {
  try {
    const parsed = JSON.parse(inputs.picks ?? '[]');
    return Array.isArray(parsed) ? (parsed as FeaturedEpisodePick[]) : [];
  } catch {
    return [];
  }
}

/**
 * The featured episode's setup in Seed with AI: the same picker as Manage, starting
 * from the show's current featured set, so the Generate step saves the final set.
 */
export function FeaturedEpisodeSetup(props: SetupComponentProps) {
  const { accessToken } = useAccessToken();
  const podcastId = typeof props.context.podcast_id === 'string' ? props.context.podcast_id : '';
  const podcastSlug = typeof props.context.podcast_slug === 'string' ? props.context.podcast_slug : undefined;
  const loaded = props.inputs.picks !== undefined;
  const { onChange } = props;

  useEffect(() => {
    if (loaded || !podcastId || !accessToken) return;
    let cancelled = false;
    fetchFeaturedForEdit(podcastId, accessToken)
      .then(({ episodes }) => {
        if (cancelled) return;
        const picks: FeaturedEpisodePick[] = episodes.map((e) => ({
          id: e.id,
          title: e.title,
          slug: e.slug,
          date_published: e.date_published,
          has_breakdown: e.has_breakdown,
        }));
        onChange('picks', JSON.stringify(picks));
      })
      .catch(() => {
        if (!cancelled) onChange('picks', '[]');
      });
    return () => {
      cancelled = true;
    };
  }, [loaded, podcastId, accessToken, onChange]);

  return (
    <div className="bg-muted/20 px-5 py-4">
      <FeaturedEpisodePicker
        podcastId={podcastId}
        podcastSlug={podcastSlug}
        picks={readPicks(props.inputs)}
        onChange={(picks) => onChange('picks', JSON.stringify(picks))}
        disabled={props.disabled || !loaded}
      />
    </div>
  );
}

export function validateFeaturedEpisodeSetup(inputs: Record<string, string>): string | null {
  return readPicks(inputs).length === 0 ? 'Pick the episode to feature.' : null;
}
