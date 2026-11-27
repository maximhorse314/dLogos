'use client';

import React from 'react';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { makeRowReview } from './makeRowReview';

export type CommentRole = 'case_maker' | 'question_poser' | 'connector' | 'friendly_disagreement';
export type CommentRow = { role: CommentRole; content: string };

const ROLE_LABELS: Record<CommentRole, string> = {
  case_maker: 'Case Maker',
  question_poser: 'Question Poser',
  connector: 'Connector',
  friendly_disagreement: 'Friendly Disagreement',
};

export const CommentsReview = makeRowReview<CommentRow>({
  newRow: () => ({ role: 'case_maker', content: '' }),
  defaultEmptyMessage: 'No seed comments.',
  defaultAddLabel: 'Add comment',
  displayName: 'CommentsReview',
  renderRow: (row, onItemChange, { disabled }) => (
    <div className="space-y-3">
      <LabeledField label="Role">
        <select
          value={row.role}
          onChange={(e) => onItemChange({ ...row, role: e.target.value as CommentRole })}
          disabled={disabled}
          className="h-8 w-full max-w-[220px] rounded-md border bg-background px-2 text-xs font-medium uppercase tracking-wide"
        >
          {(Object.keys(ROLE_LABELS) as CommentRole[]).map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
      </LabeledField>
      <LabeledField label="Comment">
        <AutoGrowTextarea
          value={row.content}
          onChange={(v) => onItemChange({ ...row, content: v })}
          disabled={disabled}
          placeholder="Comment body…"
          className="text-xs"
        />
      </LabeledField>
    </div>
  ),
});
