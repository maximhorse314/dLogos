'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { UrlField } from '@/components/admin/manage/fields/UrlField';
import { RowListEditor } from '@/components/admin/ui/shared/RowListEditor';
import type { ReviewProps } from '@/components/admin/manage/types';
import { SpeakerSocialLinkSchema } from '@/schemas/seeding';

// Row markers mirror every other review shape so the shared RowListEditor can
// split established vs. new rows and soft-delete/restore. Review-only — the
// save path (cleanProfileSocialLinks) ignores them.
export type SpeakerSocialLinkRow = {
  id?: string;
  _tempId?: string;
  name: string;
  url: string;
  _deleted?: boolean;
};

// Single-item: items[0] holds the whole `{ items }` payload (matches
// SpeakerSocialsSchema's `{ items: [...] }` shape). UPDATEs profiles.social_links.
export type SpeakerSocialsItem = { items: SpeakerSocialLinkRow[] };

function normalize(items: unknown[]): SpeakerSocialsItem {
  const first = (items[0] ?? {}) as Partial<SpeakerSocialsItem>;
  const links = Array.isArray(first.items)
    ? first.items.map((s) => {
        const o = s as Partial<SpeakerSocialLinkRow>;
        return {
          ...o,
          name: typeof o.name === 'string' ? o.name : '',
          url: typeof o.url === 'string' ? o.url : '',
        };
      })
    : [];
  return { items: links };
}

export function SpeakerSocialsReview(props: ReviewProps<SpeakerSocialsItem>) {
  const value = normalize(props.items as unknown[]);

  const setLinks = (links: SpeakerSocialLinkRow[]) => {
    // A fully-empty payload collapses to [] so the single-item section reads as
    // "nothing" (matches the podcast host_and_socials behaviour).
    const anyLink = links.some((l) => l.name.trim() || l.url.trim());
    if (!anyLink) {
      props.onChange([]);
      return;
    }
    props.onChange([{ items: links }]);
  };

  return (
    <div className="rounded-xl border bg-card p-5">
      <RowListEditor<SpeakerSocialLinkRow>
        items={value.items}
        onChange={setLinks}
        rowSchema={SpeakerSocialLinkSchema}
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
    </div>
  );
}
