'use client';

import React from 'react';
import { CategoryChipsField } from '@/components/admin/manage/fields/CategoryChipsField';
import { TagChipsField } from '@/components/admin/manage/fields/TagChipsField';
import type { FooterPanel, ReviewProps } from '@/components/admin/manage/types';
import {
  normalizeToCategorySlugs,
  getCategoryLabel,
  categoryLabelToSlug,
} from '@/constants/categories';
import { TAXONOMY_CAPS, type TaxonomySurface } from '@/constants/taxonomy';

// Single-item: items[0] holds `{ categories, tags }` — categories as canonical SLUGS
// (that is what the DB stores), tags as display names (likewise). One prompt produces
// both and one UPDATE writes both, so they are reviewed as one unit.
//
// The admin editor deliberately keeps them in SEPARATE controls even though the public
// page renders them as one undifferentiated chip row: picking from a closed registry
// and typing free text are different actions, and merging the controls would hide which
// values are constrained. The flattening is a display concern (see
// resolveDisplayTaxonomy in constants/taxonomy display helpers), not an editing one.
export type TaxonomyItem = { categories: string[]; tags: string[] };

function useTaxonomyBinding(
  items: TaxonomyItem[],
  onChange: (next: TaxonomyItem[]) => void,
) {
  const value = (items[0] ?? { categories: [], tags: [] }) as TaxonomyItem;
  const slugs = normalizeToCategorySlugs(Array.isArray(value.categories) ? value.categories : []);
  const tags = Array.isArray(value.tags) ? value.tags : [];
  // CategoryChipsField speaks LABELS, the DB speaks slugs, so convert both ways here.
  const labels = slugs.map(getCategoryLabel);

  const setLabels = (nextLabels: string[]) => {
    const nextSlugs = nextLabels.map((l) => categoryLabelToSlug(l)).filter((s): s is string => !!s);
    onChange([{ categories: nextSlugs, tags }]);
  };
  const setTags = (nextTags: string[]) => {
    onChange([{ categories: slugs, tags: nextTags }]);
  };

  return { labels, tags, setLabels, setTags };
}

export function makeTaxonomyReview(surface: TaxonomySurface) {
  const caps = TAXONOMY_CAPS[surface];

  // Body: both chip rows (removable), labelled so an admin can tell the constrained
  // list from the free-text one. Adding happens in the footer's "Add category" and
  // "Add tags" panels, which expand inside the card (see FooterPanel).
  function TaxonomyReview(props: ReviewProps<TaxonomyItem>) {
    const { labels, tags, setLabels, setTags } = useTaxonomyBinding(
      props.items as TaxonomyItem[],
      props.onChange,
    );
    return (
      <div className="space-y-3 rounded-xl border bg-card px-5 py-4">
        {caps.maxCategories > 0 && (
          <div className="space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
              Categories
            </span>
            <CategoryChipsField
              variant="chips"
              values={labels}
              onChange={setLabels}
              disabled={props.disabled}
              max={caps.maxCategories}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
            Tags
          </span>
          <TagChipsField
            variant="chips"
            values={tags}
            onChange={setTags}
            disabled={props.disabled}
            max={caps.maxTags}
          />
        </div>
      </div>
    );
  }

  type PanelProps = { items: TaxonomyItem[]; onChange: (next: TaxonomyItem[]) => void; disabled?: boolean };

  // The registry-backed category list, searchable.
  function CategoryPanel(props: PanelProps) {
    const { labels, setLabels } = useTaxonomyBinding(props.items, props.onChange);
    return (
      <CategoryChipsField variant="list" values={labels} onChange={setLabels} disabled={props.disabled} max={caps.maxCategories} />
    );
  }

  // Free-text tag entry (Enter or comma adds one).
  function TagPanel(props: PanelProps) {
    const { tags, setTags } = useTaxonomyBinding(props.items, props.onChange);
    return (
      <TagChipsField variant="picker" autoFocus values={tags} onChange={setTags} disabled={props.disabled} max={caps.maxTags} />
    );
  }

  // A tags-only surface (nomination: maxCategories 0) gets no category panel.
  const TaxonomyPanels: FooterPanel<TaxonomyItem>[] = [
    ...(caps.maxCategories > 0 ? [{ id: 'categories', label: 'Add category', Panel: CategoryPanel }] : []),
    { id: 'tags', label: 'Add tags', Panel: TagPanel },
  ];

  return { TaxonomyReview, TaxonomyPanels };
}
