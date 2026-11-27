'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { UrlField } from '@/components/admin/manage/fields/UrlField';
import { makeRowReview } from './makeRowReview';

export type PersonRow = {
  name: string;
  comment: string;          // REQUIRED — "why this catalyst"
  descriptor?: string;
  social_url?: string;
  image_url?: string;
};

export const PeopleReview = makeRowReview<PersonRow>({
  newRow: () => ({ name: '', comment: '' }),
  defaultEmptyMessage: 'No catalysts.',
  defaultAddLabel: 'Add catalyst',
  displayName: 'PeopleReview',
  renderRow: (row, onItemChange, { disabled }) => {
    // Field-level errors come from the section's rowSchema via FieldErrorContext
    // (the `name` props below) — no ad-hoc per-field checks here.
    return (
      <div className="space-y-3">
        <div className="flex gap-3 items-start">
          {row.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={row.image_url}
              alt=""
              className="w-12 h-12 rounded-full object-cover shrink-0 border"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-muted shrink-0 border flex items-center justify-center text-[10px] text-muted-foreground">
              no img
            </div>
          )}
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <LabeledField label="Name" hint="required" name="name">
              <Input
                value={row.name}
                onChange={(e) => onItemChange({ ...row, name: e.target.value })}
                disabled={disabled}
                placeholder="Name…"
                className="h-8 text-sm font-medium"
              />
            </LabeledField>
            <LabeledField label="Descriptor" name="descriptor">
              <Input
                value={row.descriptor ?? ''}
                onChange={(e) => onItemChange({ ...row, descriptor: e.target.value })}
                disabled={disabled}
                placeholder="e.g. 'Tech Journalist'"
                className="h-8 text-xs"
              />
            </LabeledField>
          </div>
        </div>
        <LabeledField label="Why this catalyst" hint="required" name="comment">
          <AutoGrowTextarea
            value={row.comment}
            onChange={(v) => onItemChange({ ...row, comment: v })}
            disabled={disabled}
            placeholder="Explain why this catalyst is relevant…"
            className="text-xs"
          />
        </LabeledField>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <UrlField
            label="Social URL"
            name="social_url"
            value={row.social_url ?? ''}
            onChange={(v) => onItemChange({ ...row, social_url: v })}
            disabled={disabled}
          />
          <UrlField
            label="Image URL"
            hint="preferred"
            name="image_url"
            value={row.image_url ?? ''}
            onChange={(v) => onItemChange({ ...row, image_url: v })}
            disabled={disabled}
          />
        </div>
      </div>
    );
  },
});
