'use client';

import React from 'react';
import { RowListEditor } from './RowListEditor';
import { PodcastSummary } from '@/components/admin/manage/atoms/PodcastSummary';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { CategoryChipsField } from '@/components/admin/manage/fields/CategoryChipsField';
import type { ReviewProps } from '@/components/admin/manage/types';

export type CategorySimilarRow = {
  categories: string[];
  description: string;
  similar_pods: Array<{ slug: string; reason: string; name?: string }>;
};

const EMPTY: CategorySimilarRow = { categories: [], description: '', similar_pods: [] };

export function CategorySimilarReview(props: ReviewProps<CategorySimilarRow>) {
  const value = props.items[0] ?? EMPTY;
  const set = (next: CategorySimilarRow) => props.onChange([next]);

  return (
    <div className="space-y-4">
      {/* Top-level fields share the same rounded-card-with-divider chrome
          as the nomination reviews. */}
      <div className="rounded-xl border bg-card overflow-hidden divide-y">
        <div className="px-5 py-4">
          <LabeledField label="Categories" hint="from the registry — pick 3-5">
            <CategoryChipsField
              values={value.categories}
              onChange={(categories) => set({ ...value, categories })}
              disabled={props.disabled}
              placeholder="Pick categories"
              max={10}
            />
          </LabeledField>
        </div>
        <div className="px-5 py-4">
          <LabeledField label="Description" hint="2–3 sentences">
            <AutoGrowTextarea
              value={value.description}
              onChange={(v) => set({ ...value, description: v })}
              disabled={props.disabled}
              placeholder="Describe the podcast…"
              className="text-sm"
            />
          </LabeledField>
        </div>
      </div>
      <section className="space-y-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Similar podcasts</span>
        <RowListEditor
          items={value.similar_pods}
          onChange={(similar_pods) => set({ ...value, similar_pods })}
          disabled={props.disabled}
          emptyMessage="No similar pods."
          onAddRow={() => ({ slug: '', reason: '', name: '' })}
          addLabel="Add similar podcast"
          renderRow={(row, _idx, onItemChange) => (
            <PodcastSummary
              value={row}
              onChange={(next) => onItemChange({ ...row, ...next })}
              disabled={props.disabled}
            />
          )}
        />
      </section>
    </div>
  );
}
