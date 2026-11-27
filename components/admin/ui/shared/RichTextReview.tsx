'use client';

import React from 'react';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import type { ReviewProps } from '@/components/admin/manage/types';

type Item = { content: string };

export function RichTextReview(props: ReviewProps<Item>) {
  const value = props.items[0]?.content ?? '';
  const setValue = (v: string) => props.onChange(v.length === 0 ? [] : [{ content: v }]);
  return (
    <div className="rounded-xl border bg-card overflow-hidden divide-y">
      <div className="px-5 py-4">
        <LabeledField label="Body" hint={props.helperText ? undefined : '150–220 words'}>
          <AutoGrowTextarea
            value={value}
            onChange={setValue}
            disabled={props.disabled}
            placeholder={props.placeholder ?? 'Edit the generated content…'}
            className="text-sm"
          />
          {props.helperText && (
            <p className="text-xs text-muted-foreground mt-1.5">{props.helperText}</p>
          )}
        </LabeledField>
      </div>
    </div>
  );
}
