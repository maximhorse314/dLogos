'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { makeRowReview } from './makeRowReview';

export type TopicRow = {
  // Optional per-row identity. Present on rows loaded from the database in
  // the manual-edit flow so the merge save target can map updates back to
  // existing rows; absent on rows the admin just added.
  id?: string;
  type: 'statement' | 'question';
  title: string;
  description: string;
  // Admin "feature this topic" flag (surfaces it in the topics carousel).
  is_featured?: boolean;
  // Origin of the row (topics.source column: 'ai' | 'user'). Note the DB
  // only distinguishes AI-seeded vs not — a fan-submitted topic and one an
  // admin types by hand in this modal are both 'user', so this can only
  // label a row "AI-seeded", never "written by a fan" specifically.
  source?: 'ai' | 'user';
};

export const TopicsReview = makeRowReview<TopicRow>({
  newRow: () => ({ type: 'statement', title: '', description: '' }),
  defaultEmptyMessage: 'No topics or questions.',
  defaultAddLabel: 'Add topic / question',
  displayName: 'TopicsReview',
  renderRow: (row, onItemChange, { disabled }) => (
    <div className="space-y-3">
      {row.source && (
        <span
          className={
            row.source === 'ai'
              ? 'inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide bg-dld-gold2/15 text-dld-goldInk'
              : 'inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide bg-muted text-muted-foreground'
          }
        >
          {row.source === 'ai' ? 'AI-seeded' : 'Not AI-seeded'}
        </span>
      )}
      <div className="grid grid-cols-[110px_1fr] gap-3">
        <LabeledField label="Type">
          <select
            value={row.type}
            onChange={(e) => onItemChange({ ...row, type: e.target.value as TopicRow['type'] })}
            disabled={disabled}
            className="h-8 w-full rounded-md border bg-background px-2 text-xs font-medium uppercase tracking-wide"
          >
            <option value="statement">Topic</option>
            <option value="question">Question</option>
          </select>
        </LabeledField>
        <LabeledField
          label={row.type === 'question' ? 'Question' : 'Title'}
          hint={row.type === 'question' ? 'must end with ?' : undefined}
          name="title"
        >
          <Input
            value={row.title}
            onChange={(e) => onItemChange({ ...row, title: e.target.value })}
            disabled={disabled}
            placeholder={row.type === 'question' ? 'Question…' : 'Topic title…'}
            className="h-8 text-sm"
          />
        </LabeledField>
      </div>
      <LabeledField label="Meta / context" name="description">
        <AutoGrowTextarea
          value={row.description}
          onChange={(v) => onItemChange({ ...row, description: v })}
          disabled={disabled}
          placeholder="Why this matters / framing for voters…"
          className="text-xs"
        />
      </LabeledField>
      {/* Feature toggle — surfaces this topic in the nomination's topics carousel. */}
      <Label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        Feature in topics carousel
        <Switch
          checked={row.is_featured ?? false}
          onCheckedChange={(v) => onItemChange({ ...row, is_featured: v })}
          disabled={disabled}
        />
      </Label>
    </div>
  ),
});
