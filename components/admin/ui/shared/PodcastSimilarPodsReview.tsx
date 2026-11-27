'use client';

import React from 'react';
import { SimilarPodsReview, type SimilarPodRow } from '@/components/admin/ui/shared/SimilarPodsReview';
import type { ReviewProps } from '@/components/admin/manage/types';

// Single-item wrapper: items[0] holds the full { similar_pods } list (a
// page_config array written via shallow merge, so the whole array is saved). The
// inner editing UI is the existing row-list SimilarPodsReview; we just adapt the
// single-item ⇄ row-list boundary.
export type PodcastSimilarPodsItem = { similar_pods: SimilarPodRow[] };

export function PodcastSimilarPodsReview(props: ReviewProps<PodcastSimilarPodsItem>) {
  const inner = (props.items[0]?.similar_pods ?? []) as SimilarPodRow[];
  return (
    <SimilarPodsReview
      {...props}
      items={inner}
      onChange={(next) => props.onChange([{ similar_pods: next as SimilarPodRow[] }])}
      // The section footer renders the Add button (addActions), so suppress the
      // review's own internal adder.
      hideInternalAdd
      // rowSchema gates the wrapper object in the manage/seed flow; the inner
      // row component doesn't need it.
      rowSchema={undefined}
    />
  );
}
