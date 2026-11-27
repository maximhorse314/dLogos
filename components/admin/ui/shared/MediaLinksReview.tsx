'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { UrlField } from '@/components/admin/manage/fields/UrlField';
import { makeRowReview } from './makeRowReview';

export type MediaLinkRow = {
  // Optional per-row identity. Present on existing rows the admin is editing
  // in merge mode; absent on rows the admin just added (or in replace mode).
  id?: string;
  url: string;
  description: string;
  title?: string;
  // 'media' renders as an embed (X/YouTube), 'link' as a link card. Admin-chosen
  // here rather than only auto-inferred from the URL.
  asset_type?: 'media' | 'link';
  // Admin "feature on" placement flags (podcast_embedded_media columns). Control
  // where this post surfaces beyond the nomination page.
  show_on_podcast?: boolean;
  show_on_speaker?: boolean;
  show_on_nomination?: boolean;
};

// One placement toggle ("Feature on …").
function FeatureToggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </Label>
  );
}

export const MediaLinksReview = makeRowReview<MediaLinkRow>({
  newRow: () => ({ url: '', description: '' }),
  defaultEmptyMessage: 'No links.',
  defaultAddLabel: 'Add link',
  displayName: 'MediaLinksReview',
  // Embedded media is the one section where row order maps to display order on
  // the read side, so it opts in to up/down controls.
  showOrderControls: true,
  renderRow: (row, onItemChange, { disabled, props }) => (
    <div className="space-y-3">
      {!!props.showTitle && (
        <LabeledField label="Title">
          <Input
            value={row.title ?? ''}
            onChange={(e) => onItemChange({ ...row, title: e.target.value })}
            disabled={disabled}
            placeholder="Title…"
            className="h-8 text-sm font-medium"
          />
        </LabeledField>
      )}
      {/* Top-align the columns: when the URL field shows an inline error below the
          input, items-end would drop the Type select to match the taller column.
          items-start keeps Type aligned to the URL input regardless of the error. */}
      <div className="grid grid-cols-[110px_1fr] gap-3 items-start">
        <LabeledField label="Type">
          <select
            value={row.asset_type ?? 'media'}
            onChange={(e) => onItemChange({ ...row, asset_type: e.target.value as MediaLinkRow['asset_type'] })}
            disabled={disabled}
            className="h-8 w-full rounded-md border bg-background px-2 text-xs font-medium uppercase tracking-wide"
          >
            <option value="media">Media</option>
            <option value="link">Link</option>
          </select>
        </LabeledField>
        <UrlField
          label="URL"
          name="url"
          value={row.url}
          onChange={(v) => onItemChange({ ...row, url: v })}
          disabled={disabled}
        />
      </div>
      <LabeledField label="Description" name="description">
        <AutoGrowTextarea
          value={row.description}
          onChange={(v) => onItemChange({ ...row, description: v })}
          disabled={disabled}
          placeholder="Why this link is relevant…"
          className="text-xs"
        />
      </LabeledField>
      {/* Feature placement — where this post surfaces. Nomination is the default
          home; podcast/speaker "feature" it onto those pages too. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
          Feature on
        </span>
        <FeatureToggle
          label="Nomination"
          checked={row.show_on_nomination ?? true}
          onChange={(v) => onItemChange({ ...row, show_on_nomination: v })}
          disabled={disabled}
        />
        <FeatureToggle
          label="Podcast"
          checked={row.show_on_podcast ?? false}
          onChange={(v) => onItemChange({ ...row, show_on_podcast: v })}
          disabled={disabled}
        />
        <FeatureToggle
          label="Speaker"
          checked={row.show_on_speaker ?? false}
          onChange={(v) => onItemChange({ ...row, show_on_speaker: v })}
          disabled={disabled}
        />
      </div>
    </div>
  ),
});
