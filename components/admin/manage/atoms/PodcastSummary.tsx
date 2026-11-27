'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';

export type PodcastSummaryValue = {
  /** Podcast slug — primary identifier the save target resolves against. */
  slug?: string;
  name?: string;
  reason?: string;
};

export function PodcastSummary(props: {
  value: PodcastSummaryValue;
  onChange: (next: PodcastSummaryValue) => void;
  disabled?: boolean;
  /** Hide the slug input (useful when the slug is fixed and the admin only
   *  edits name/reason). Defaults to showing the slug. */
  showSlug?: boolean;
}) {
  return (
    <div className="space-y-3">
      {props.showSlug !== false && (
        <LabeledField label="Slug" hint="must match a real podcast">
          <Input
            value={props.value.slug ?? ''}
            onChange={(e) => props.onChange({ ...props.value, slug: e.target.value })}
            disabled={props.disabled}
            placeholder="podcast-slug"
            className="h-8 text-xs font-mono"
          />
        </LabeledField>
      )}
      <LabeledField label="Display name" hint="optional override">
        <Input
          value={props.value.name ?? ''}
          onChange={(e) => props.onChange({ ...props.value, name: e.target.value })}
          disabled={props.disabled}
          placeholder="Title shown on the card"
          className="h-8 text-sm"
        />
      </LabeledField>
      <LabeledField label="Why fans would enjoy it">
        <AutoGrowTextarea
          value={props.value.reason ?? ''}
          onChange={(v) => props.onChange({ ...props.value, reason: v })}
          disabled={props.disabled}
          placeholder="One sentence on the overlap — what about this pairing makes it a fit?"
          className="text-xs"
        />
      </LabeledField>
    </div>
  );
}
