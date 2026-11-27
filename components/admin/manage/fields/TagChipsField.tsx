'use client';

import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  filterToValidTags,
  normalizeTagDisplay,
  tagDedupeKey,
  MAX_TAG_LENGTH,
} from '@/constants/taxonomy';

export interface TagChipsFieldProps {
  values: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /** Trigger label when nothing is selected. */
  placeholder?: string;
  /** Hard cap on chips. Always pass the surface's TAXONOMY_CAPS[...].maxTags. */
  max: number;
  className?: string;
  /** 'full' (default) chips + the add control, 'chips' body-only, 'picker' footer-only. */
  variant?: 'full' | 'chips' | 'picker';
  /** Focus the input on mount (a footer panel that just opened). */
  autoFocus?: boolean;
}

/**
 * Free-text chips for TAGS — the deliberate sibling of CategoryChipsField, not a
 * variant of it.
 *
 * The two look alike on screen and behave nothing alike underneath. Categories are a
 * closed registry, so that field is a searchable picker that REFUSES anything off-list.
 * Tags have no registry by design, so this one is a text input that accepts whatever an
 * admin types and leans on constants/taxonomy.ts to keep the vocabulary from rotting:
 * normalizeTagDisplay on entry, tagDedupeKey for case-insensitive duplicate detection,
 * filterToValidTags as the final gate. Folding both into one component would have meant
 * a prop that flips its core interaction model, and would have put free-text entry one
 * boolean away from the episode-breakdown surface that also renders CategoryChipsField.
 *
 * Casing is preserved as typed, so "AI Safety" and "mRNA" survive; duplicates are
 * matched case-insensitively, so typing "ai safety" when "AI Safety" exists is rejected
 * rather than silently creating a near-twin.
 */
export function TagChipsField(props: TagChipsFieldProps) {
  const { max } = props;
  // Sanitize on the way in so a stale row saved before the cap tightened cannot make
  // the editor show more chips than the schema will accept on save.
  const sanitized = filterToValidTags(props.values, max);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const atMax = sanitized.length >= max;
  const variant = props.variant ?? 'full';
  const showChips = variant !== 'picker';
  const showInput = variant !== 'chips';

  function commitDraft() {
    const display = normalizeTagDisplay(draft);
    if (!display) {
      setDraft('');
      setError(null);
      return;
    }
    if (display.length > MAX_TAG_LENGTH) {
      setError(`Keep tags under ${MAX_TAG_LENGTH} characters.`);
      return;
    }
    if (atMax) {
      setError(`Up to ${max} tags.`);
      return;
    }
    const key = tagDedupeKey(display);
    if (sanitized.some((t) => tagDedupeKey(t) === key)) {
      // Named explicitly rather than silently ignored: the existing chip may differ in
      // casing, so "nothing happened" would look like a broken input.
      setError(`"${display}" is already tagged.`);
      return;
    }
    props.onChange([...sanitized, display]);
    setDraft('');
    setError(null);
  }

  function removeChip(tag: string) {
    props.onChange(sanitized.filter((t) => t !== tag));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      // Enter must not reach an enclosing form and submit the modal.
      e.preventDefault();
      commitDraft();
      return;
    }
    // Backspace on an empty input removes the last chip — standard tag-input behavior.
    if (e.key === 'Backspace' && draft === '' && sanitized.length > 0) {
      e.preventDefault();
      removeChip(sanitized[sanitized.length - 1]);
    }
  }

  return (
    <div className={props.className ?? ''}>
      <div className="flex flex-wrap items-center gap-1.5">
        {showChips && sanitized.length === 0 && variant === 'chips' && (
          <span className="text-xs text-muted-foreground italic">No tags added.</span>
        )}
        {showChips && sanitized.map((tag) => (
          <span
            key={tagDedupeKey(tag)}
            className="inline-flex items-center gap-1 rounded-full border bg-muted/40 pl-2.5 pr-1 py-0.5 text-[11px] font-medium"
          >
            <span>{tag}</span>
            {!props.disabled && (
              <button
                type="button"
                onClick={() => removeChip(tag)}
                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                aria-label={`Remove ${tag}`}
              >
                <X className="w-2.5 h-2.5" strokeWidth={2.5} />
              </button>
            )}
          </span>
        ))}
        {showInput && (
          <span className="inline-flex items-center gap-1 rounded-full border border-dashed bg-background pl-2 pr-1 py-0.5">
            <Plus className="w-3 h-3 shrink-0 text-muted-foreground" strokeWidth={2.5} />
            <input
              type="text"
              value={draft}
              disabled={props.disabled || atMax}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={onKeyDown}
              onBlur={commitDraft}
              placeholder={atMax ? `Up to ${max} tags` : (props.placeholder ?? 'Add tag')}
              aria-label="Add tag"
              autoFocus={props.autoFocus}
              maxLength={MAX_TAG_LENGTH}
              size={Math.max((props.placeholder ?? 'Add tag').length, draft.length + 1)}
              className="bg-transparent text-[11px] font-medium placeholder:text-muted-foreground/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            />
          </span>
        )}
        {showInput && (
          <span className="text-[10px] text-muted-foreground">
            {sanitized.length} / {max}
            {atMax && <span className="ml-1 text-amber-600 dark:text-amber-400">at limit</span>}
          </span>
        )}
      </div>
      {showInput && error && (
        <p className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-400">{error}</p>
      )}
    </div>
  );
}
