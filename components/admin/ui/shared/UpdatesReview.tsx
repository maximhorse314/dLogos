'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { makeRowReview } from './makeRowReview';

export type UpdateRow = { title: string; content: string };

export const UpdatesReview = makeRowReview<UpdateRow>({
  newRow: () => ({ title: '', content: '' }),
  defaultEmptyMessage: 'No updates.',
  defaultAddLabel: 'Add update',
  displayName: 'UpdatesReview',
  renderRow: (row, onItemChange, { disabled }) => (
    <div className="space-y-3">
      <LabeledField label="Title" hint="emoji marker optional" name="title">
        <Input
          value={row.title}
          onChange={(e) => onItemChange({ ...row, title: e.target.value })}
          disabled={disabled}
          placeholder="Title…"
          className="h-8 text-sm font-medium"
        />
      </LabeledField>
      <LabeledField label="Body" name="content">
        <AutoGrowTextarea
          value={row.content}
          onChange={(v) => onItemChange({ ...row, content: v })}
          disabled={disabled}
          placeholder="1–2 sentences…"
          className="text-xs"
        />
      </LabeledField>
    </div>
  ),
});
