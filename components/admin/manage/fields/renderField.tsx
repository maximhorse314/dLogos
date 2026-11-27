'use client';

// components/admin/manage/fields/renderField.tsx
//
// Generic FieldDef → React renderer. Pair with the FieldDef union in
// `./types.ts` to drive forms from a schema instead of hand-wiring each
// row. Uses the manage-suite primitives so styling stays consistent.

import React from 'react';
import { FieldDef } from './types';
import { AutoGrowTextarea } from './AutoGrowTextarea';
import { LabeledField } from './LabeledField';
import { UrlField } from './UrlField';
import { CategoryChipsField } from './CategoryChipsField';
import { SelectField } from './SelectField';

export interface RenderFieldProps {
  def: FieldDef;
  value: unknown;
  onChange: (next: unknown) => void;
  disabled?: boolean;
}

export function RenderField({ def, value, onChange, disabled }: RenderFieldProps) {
  switch (def.kind) {
    case 'textarea':
      return (
        <LabeledField label={def.label} hint={def.hint}>
          <AutoGrowTextarea
            value={String(value ?? '')}
            onChange={onChange as (v: string) => void}
            placeholder={def.placeholder}
            minHeight={def.minHeight}
            maxHeight={def.maxHeight}
            className={def.className}
            disabled={disabled}
          />
        </LabeledField>
      );
    case 'select':
      return (
        <SelectField
          label={def.label}
          hint={def.hint}
          options={def.options}
          value={String(value ?? '')}
          onChange={onChange as (v: string) => void}
          disabled={disabled}
        />
      );
    case 'url':
      return (
        <LabeledField label={def.label} hint={def.hint}>
          <UrlField
            value={String(value ?? '')}
            onChange={onChange as (v: string) => void}
            disabled={disabled}
          />
        </LabeledField>
      );
    case 'chips':
      return (
        <LabeledField label={def.label} hint={def.hint}>
          <CategoryChipsField
            values={(value as string[]) ?? []}
            onChange={onChange as (v: string[]) => void}
            max={def.max}
            disabled={disabled}
          />
        </LabeledField>
      );
    case 'text':
      return (
        <LabeledField label={def.label} hint={def.hint}>
          <input
            type="text"
            className="w-full rounded-md border bg-transparent px-3 py-2 text-sm"
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            placeholder={def.placeholder}
            disabled={disabled}
          />
        </LabeledField>
      );
  }
}
