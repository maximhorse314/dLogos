'use client';

import React from 'react';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import type { ReviewProps } from '@/components/admin/manage/types';
import { getRowErrors } from '@/utils/admin/validateRows';

const BODY_MIN_HEIGHT = 120;
const BODY_MAX_HEIGHT = 360;

// Single-item: items[0] holds the whole `{ bio }` payload. UPDATEs profiles.bio.
export type SpeakerBioItem = { bio: string };

export function SpeakerBioReview(props: ReviewProps<SpeakerBioItem>) {
  const value = (props.items[0] ?? { bio: '' }) as SpeakerBioItem;
  const bio = typeof value.bio === 'string' ? value.bio : '';

  // Surface the rowSchema error only once the admin has typed something — an
  // empty draft is "no content yet", not an error.
  const started = bio.trim().length > 0;
  const rowErrors = props.rowSchema && started ? getRowErrors(props.rowSchema, { bio }) : null;

  const commit = (next: string) => {
    // Empty → clear the draft so the save is a no-op (an empty bio is not a
    // valid write; the schema requires non-empty).
    if (!next.trim()) {
      props.onChange([]);
      return;
    }
    props.onChange([{ bio: next }]);
  };

  return (
    <div className="rounded-xl border bg-card p-5">
      <LabeledField label="Bio" hint="Public-facing biography" error={rowErrors?.bio}>
        <AutoGrowTextarea
          value={bio}
          onChange={commit}
          disabled={props.disabled}
          placeholder="Edit the speaker's bio…"
          minHeight={BODY_MIN_HEIGHT}
          maxHeight={BODY_MAX_HEIGHT}
          className="text-sm"
        />
      </LabeledField>
    </div>
  );
}
