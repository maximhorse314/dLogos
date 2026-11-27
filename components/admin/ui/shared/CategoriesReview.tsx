'use client';

import React from 'react';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { CategoryChipsField } from '@/components/admin/manage/fields/CategoryChipsField';
import type { ReviewProps } from '@/components/admin/manage/types';

export type CategoriesRow = {
  categories: string[];
  description: string;
};

const EMPTY: CategoriesRow = { categories: [], description: '' };

/**
 * Single-item review for the `categories` section. items[0] holds the full
 * `{ categories, description }` payload — the registry sets `singleItem: true`
 * so the modal treats this as one logical row, not a list.
 */
export function CategoriesReview(props: ReviewProps<CategoriesRow>) {
  const value = props.items[0] ?? EMPTY;
  const set = (next: CategoriesRow) => props.onChange([next]);

  return (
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
  );
}
