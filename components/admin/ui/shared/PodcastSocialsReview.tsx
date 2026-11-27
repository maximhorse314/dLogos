'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { UrlField } from '@/components/admin/manage/fields/UrlField';
import { RowListEditor } from '@/components/admin/ui/shared/RowListEditor';
import type { ReviewProps } from '@/components/admin/manage/types';
import { PodcastSocialLinkSchema } from '@/schemas/seeding';

// Row markers (`id` for a loaded row, `_tempId` for a generated one, `_deleted`
// for a soft-deleted one) mirror every other review shape so the shared
// RowListEditor can split established vs. new rows and soft-delete/restore. They
// are review-only: the save path (cleanSocialLinks) ignores them.
export type PodcastSocialLink = {
  id?: string;
  _tempId?: string;
  name: string;
  url: string;
  // Pass-through (preserved on edit so a custom uploaded icon isn't dropped).
  platform?: string;
  custom_icon_url?: string;
  _deleted?: boolean;
};

// Single-item: items[0] holds the whole `{ social_links }` payload (→ podcasts.social_links).
export type PodcastSocialsItem = {
  social_links: PodcastSocialLink[];
};

// Keep the row markers (id/_tempId/_deleted) so an edit doesn't strip a loaded
// row's identity (which would bounce it from the solid card into the dashed "New"
// card and read as dirty on every keystroke).
function normalize(items: unknown[]): PodcastSocialsItem {
  const first = (items[0] ?? {}) as Partial<PodcastSocialsItem>;
  const social_links = Array.isArray(first.social_links)
    ? first.social_links.map((s) => {
        const o = s as Partial<PodcastSocialLink>;
        // Spread first to preserve pass-through + marker fields, then coerce name/url.
        return {
          ...o,
          name: typeof o.name === 'string' ? o.name : '',
          url: typeof o.url === 'string' ? o.url : '',
        };
      })
    : [];
  return { social_links };
}

export function PodcastSocialsReview(props: ReviewProps<PodcastSocialsItem>) {
  const value = normalize(props.items as unknown[]);

  const setLinks = (social_links: PodcastSocialLink[]) => {
    // No links at all collapses to [] so the single-item section reads as "nothing".
    const anyLink = social_links.some((l) => l.name.trim() || l.url.trim());
    props.onChange(anyLink ? [{ social_links }] : []);
  };

  // "Add social link" lives in the section footer (addActions).
  return (
    <RowListEditor<PodcastSocialLink>
      items={value.social_links}
      onChange={setLinks}
      rowSchema={PodcastSocialLinkSchema}
      disabled={props.disabled}
      emptyMessage="No social links."
      renderRow={(link, _idx, onItemChange) => (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LabeledField label="Name" name="name">
            <Input
              value={link.name}
              onChange={(e) => onItemChange({ ...link, name: e.target.value })}
              disabled={props.disabled}
              placeholder="e.g. X, Website, YouTube"
              className="h-8 text-xs"
            />
          </LabeledField>
          <UrlField
            label="URL"
            name="url"
            value={link.url}
            onChange={(v) => onItemChange({ ...link, url: v })}
            disabled={props.disabled}
          />
        </div>
      )}
    />
  );
}
