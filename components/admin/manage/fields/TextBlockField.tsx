'use client';

import React from 'react';
import { LabeledField } from './LabeledField';
import { AutoGrowTextarea } from './AutoGrowTextarea';

export interface TextBlockFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Defaults to 120px so multi-paragraph bodies have room without dwarfing the form. */
  minHeight?: number;
  /** Defaults to 360px — past this the textarea scrolls internally. */
  maxHeight?: number;
  disabled?: boolean;
}

/**
 * `<LabeledField>` wrapping `<AutoGrowTextarea>` with sensible defaults
 * for paragraph-length bodies (120–360px). Use for fields like
 * descriptions, bios, or anything else that should always feel "tall
 * enough" without forcing the form to scroll.
 */
export function TextBlockField({
  label,
  hint,
  value,
  onChange,
  placeholder,
  minHeight = 120,
  maxHeight = 360,
  disabled,
}: TextBlockFieldProps) {
  return (
    <LabeledField label={label} hint={hint}>
      <AutoGrowTextarea
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        minHeight={minHeight}
        maxHeight={maxHeight}
        disabled={disabled}
        className="text-sm"
      />
    </LabeledField>
  );
}
