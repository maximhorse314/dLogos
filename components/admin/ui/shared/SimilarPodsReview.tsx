'use client';

import React from 'react';
import { PodcastSummary } from '@/components/admin/manage/atoms/PodcastSummary';
import { makeRowReview } from './makeRowReview';

export type SimilarPodRow = {
  slug: string;
  reason: string;
  name?: string;
  // Pass-through fields the V3 page renders (image_url, host). The review doesn't
  // edit them, but they MUST round-trip so a save never drops them (page_config
  // .similar_pods is overwritten wholesale).
  image_url?: string;
  host?: string;
};

/**
 * Row-list review for the `similar_podcasts` section.
 *
 * The "Add similar podcast" button does NOT live in this component's body —
 * the registry entry sets `addActions` so the SeedingModal renders the
 * Add button in the accordion's footer slot instead. `hideInternalAdd`
 * (threaded by makeRowReview) suppresses RowListEditor's internal Add.
 */
export const SimilarPodsReview = makeRowReview<SimilarPodRow>({
  newRow: () => ({ slug: '', reason: '', name: '' }),
  defaultEmptyMessage: 'No similar pods.',
  defaultAddLabel: 'Add similar podcast',
  displayName: 'SimilarPodsReview',
  renderRow: (row, onItemChange, { disabled }) => (
    <PodcastSummary
      value={row}
      onChange={(next) => onItemChange({ ...row, ...next })}
      disabled={disabled}
    />
  ),
});
