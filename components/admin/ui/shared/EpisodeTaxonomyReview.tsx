'use client';

import React from 'react';
import { CategoryChipsField } from '@/components/admin/manage/fields/CategoryChipsField';
import { TagChipsField } from '@/components/admin/manage/fields/TagChipsField';
import type { ReviewProps } from '@/components/admin/manage/types';
import {
  normalizeToCategorySlugs,
  getCategoryLabel,
  categoryLabelToSlug,
} from '@/constants/categories';
import { TAXONOMY_CAPS } from '@/constants/taxonomy';

// One review row per episode. This is the MULTI-ROW counterpart to
// makeTaxonomyReview's single-item editor, which binds items[0] and therefore cannot
// express a list — hence a separate component rather than a flag on that factory.
//
// Caps come from the `topic` surface (2 categories / 3 tags), matching the prompt's
// stated ceiling: they apply to each episode individually, and one episode is a
// narrower subject than the whole show.
export type EpisodeTaxonomyItem = {
  /** episodes.id — the write's match key. Carried through the round-trip untouched. */
  episode_id: string;
  /** Display only, so a human can tell the rows apart; never written back. */
  title?: string;
  categories: string[];
  tags: string[];
};

const caps = TAXONOMY_CAPS.topic;

export function EpisodeTaxonomyReview(props: ReviewProps<EpisodeTaxonomyItem>) {
  const items = (props.items ?? []) as EpisodeTaxonomyItem[];

  // Replace one row by INDEX rather than by episode_id: two rows sharing an id would
  // otherwise be edited together, and index is what the list actually renders.
  const patchRow = (index: number, patch: Partial<EpisodeTaxonomyItem>) => {
    props.onChange(items.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  if (items.length === 0) {
    return (
      <p className="rounded-xl border bg-card px-5 py-4 text-sm text-muted-foreground">
        {props.emptyMessage ?? 'No episodes to classify yet. Episodes appear here once the show’s feed has synced.'}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((row, index) => {
        const slugs = normalizeToCategorySlugs(Array.isArray(row.categories) ? row.categories : []);
        const tags = Array.isArray(row.tags) ? row.tags : [];
        // CategoryChipsField speaks LABELS while the DB stores slugs, so convert both
        // ways at this boundary — same as the single-item editor.
        const labels = slugs.map(getCategoryLabel);

        const setLabels = (nextLabels: string[]) => {
          patchRow(index, {
            categories: nextLabels
              .map((l) => categoryLabelToSlug(l))
              .filter((s): s is string => !!s),
          });
        };

        return (
          <div key={`${row.episode_id}-${index}`} className="space-y-3 rounded-xl border bg-card px-5 py-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium leading-snug text-foreground">
                {row.title?.trim() || 'Untitled episode'}
              </p>
              {/* The id is shown because it is what gets written, so an admin can tell
                  two same-titled episodes apart ("Q&A", "Part 2" recur on long shows). */}
              <span className="block font-mono text-[10px] text-muted-foreground/60">
                {row.episode_id}
              </span>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                Categories
              </span>
              {/* The row's own chips + picker (expanded inline): the single-item editor
                  puts its picker in a footer panel, but a footer control cannot address
                  a specific row of a list. */}
              <CategoryChipsField
                values={labels}
                onChange={setLabels}
                disabled={props.disabled}
                placeholder="Pick categories"
                max={caps.maxCategories}
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                Tags
              </span>
              <TagChipsField
                values={tags}
                onChange={(nextTags) => patchRow(index, { tags: nextTags })}
                disabled={props.disabled}
                max={caps.maxTags}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
