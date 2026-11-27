'use client';

import React, { useEffect, useState } from 'react';
import { formatMs, parseClock } from '@/lib/episodes/time';
import { cn } from '@/utils/utils';

export interface TimestampFieldProps {
  /** Milliseconds into the episode; null = no timestamp. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** An empty field is null (optional) or keeps the last valid value (required). */
  optional?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * A moment in the episode, typed as "m:ss" / "h:mm:ss" and stored as milliseconds.
 * The text is local until it parses, so a half-typed "1:2" doesn't reset the value.
 */
export function TimestampField({ value, onChange, optional, disabled, className }: TimestampFieldProps) {
  const [text, setText] = useState(value === null ? '' : formatMs(value));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(value === null ? '' : formatMs(value));
    setInvalid(false);
  }, [value]);

  const commit = (raw: string) => {
    if (!raw.trim()) {
      if (optional) onChange(null);
      else setInvalid(true);
      return;
    }
    const ms = parseClock(raw);
    if (ms === null) setInvalid(true);
    else onChange(ms);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      placeholder={optional ? '—' : '0:00'}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        setInvalid(false);
      }}
      onBlur={(e) => commit(e.target.value)}
      aria-invalid={invalid || undefined}
      aria-label="Timestamp (m:ss)"
      title="m:ss or h:mm:ss"
      className={cn(
        'h-8 w-20 rounded-md border bg-background px-2 font-mono text-xs tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
        invalid && 'border-destructive',
        className,
      )}
    />
  );
}
