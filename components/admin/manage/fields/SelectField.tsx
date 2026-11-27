'use client';

import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LabeledField } from './LabeledField';

export interface SelectFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  /** Optional placeholder shown when `value` is empty. */
  placeholder?: string;
}

/**
 * Thin Radix-based select wrapped in `<LabeledField>`. Visual conventions
 * match the rest of the manage-suite forms — the trigger picks up the
 * shadcn select chrome (h-9, rounded-md, border-input, etc.) and the label
 * uses the same uppercase tracking style as `LabeledField` peers.
 */
export function SelectField({
  label,
  hint,
  value,
  onChange,
  options,
  disabled,
  placeholder,
}: SelectFieldProps) {
  return (
    <LabeledField label={label} hint={hint}>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="h-9 text-sm">
          <SelectValue placeholder={placeholder ?? 'Select…'} />
        </SelectTrigger>
        {/* Above the Admin Hub's dialog (hub.module.css .panel, z-101), like ProfileViewOverridePicker. */}
        <SelectContent className="z-[130]">
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </LabeledField>
  );
}
