'use client';

import React from 'react';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import type { ReviewProps } from '@/components/admin/manage/types';
import { getRowErrors } from '@/utils/admin/validateRows';

const BODY_MIN_HEIGHT = 120;
const BODY_MAX_HEIGHT = 360;

// Single-item: items[0] holds the whole `{ description }` payload. The podcast
// `description` section UPDATEs podcasts.description.
export type PodcastDescriptionItem = { description: string };

export function PodcastDescriptionReview(props: ReviewProps<PodcastDescriptionItem>) {
  const value = (props.items[0] ?? { description: '' }) as PodcastDescriptionItem;
  const description = typeof value.description === 'string' ? value.description : '';

  // Surface the rowSchema error only once the admin has typed something — an
  // empty draft is "no content yet", not an error.
  const started = description.trim().length > 0;
  const rowErrors = props.rowSchema && started ? getRowErrors(props.rowSchema, { description }) : null;

  const commit = (next: string) => {
    // Empty → clear the draft so the save is a no-op (an empty description is not
    // a valid write; the schema requires non-empty).
    if (!next.trim()) {
      props.onChange([]);
      return;
    }
    props.onChange([{ description: next }]);
  };

  return (
    <div className="rounded-xl border bg-card p-5">
      <LabeledField label="Description" hint="2–4 sentences, public-facing" error={rowErrors?.description}>
        <AutoGrowTextarea
          value={description}
          onChange={commit}
          disabled={props.disabled}
          placeholder="Edit the podcast description…"
          minHeight={BODY_MIN_HEIGHT}
          maxHeight={BODY_MAX_HEIGHT}
          className="text-sm"
        />
      </LabeledField>
    </div>
  );
}
