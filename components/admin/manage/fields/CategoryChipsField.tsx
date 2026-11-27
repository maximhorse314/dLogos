'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronUp, Plus, Search, X } from 'lucide-react';
import {
  CATEGORIES_BY_DOMAIN,
  filterToValidCategoryLabels,
  isValidCategoryLabel,
} from '@/constants/categories';

export interface CategoryChipsFieldProps {
  values: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /** Used for the trigger label when nothing is selected. */
  placeholder?: string;
  /** Caps how many chips can be selected. Defaults to 10 (matches category_similar parser). */
  max?: number;
  className?: string;
  /**
   * Which parts to render:
   *  - 'full'   (default) chips + the add button, which expands the list below them.
   *  - 'chips'  only the selected chips (e.g. in a section body).
   *  - 'picker' only the add button and the list it expands.
   *  - 'list'   only the list, always open (e.g. a section card's footer panel).
   */
  variant?: 'full' | 'chips' | 'picker' | 'list';
}

/**
 * Chips + registry-backed picker for category labels from `constants/categories.ts`.
 *
 * The picker is a search input over a list grouped by domain, EXPANDED INLINE under
 * the button rather than in a popover: a popover portals to <body> at z-50 and lands
 * under the Admin Hub's dialog. Multi-select: clicking a row toggles the label.
 *
 * Anything outside the registry is filtered out by `filterToValidCategoryLabels`
 * so saves never persist fabricated labels — but the field also gates new
 * additions client-side so admins don't drift from the canonical list.
 */
export function CategoryChipsField(props: CategoryChipsFieldProps) {
  const max = props.max ?? 10;
  // Drop anything that isn't in the registry — protects against stale rows
  // that were saved before the constraint shipped.
  const sanitized = useMemo(() => filterToValidCategoryLabels(props.values), [props.values]);
  const sanitizedSet = useMemo(() => new Set(sanitized), [sanitized]);
  const [open, setOpen] = useState(false);

  function toggle(label: string) {
    if (!isValidCategoryLabel(label)) return;
    if (sanitizedSet.has(label)) {
      props.onChange(sanitized.filter((s) => s !== label));
    } else {
      if (sanitized.length >= max) return;
      props.onChange([...sanitized, label]);
    }
  }

  function removeChip(label: string) {
    props.onChange(sanitized.filter((s) => s !== label));
  }

  const atMax = sanitized.length >= max;
  const variant = props.variant ?? 'full';
  const list = (
    <CategoryList selected={sanitizedSet} count={sanitized.length} max={max} onToggle={toggle} disabled={props.disabled} />
  );
  if (variant === 'list') return <div className={props.className}>{list}</div>;

  const showChips = variant !== 'picker';
  const showPicker = variant !== 'chips';

  return (
    <div className={`space-y-2 ${props.className ?? ''}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {showChips && sanitized.length === 0 && variant === 'chips' && (
          <span className="text-xs text-muted-foreground italic">No categories selected.</span>
        )}
        {showChips && sanitized.map((label) => (
          <span
            key={label}
            className="inline-flex items-center gap-1 rounded-full border bg-muted/40 pl-2.5 pr-1 py-0.5 text-[11px] font-medium"
          >
            <span>{label}</span>
            {!props.disabled && (
              <button
                type="button"
                onClick={() => removeChip(label)}
                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                aria-label={`Remove ${label}`}
              >
                <X className="w-2.5 h-2.5" strokeWidth={2.5} />
              </button>
            )}
          </span>
        ))}
        {showPicker && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            disabled={props.disabled || (atMax && !open)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 rounded-full border border-dashed bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-background"
            title={atMax ? `Up to ${max} categories` : 'Add category'}
          >
            {open ? <ChevronUp className="w-3 h-3" strokeWidth={2.5} /> : <Plus className="w-3 h-3" strokeWidth={2.5} />}
            {open ? 'Done' : sanitized.length === 0 ? (props.placeholder ?? 'Add category') : 'Add'}
          </button>
        )}
      </div>
      {showPicker && open && list}
    </div>
  );
}

/** The registry list with its search — what the add button expands. */
function CategoryList({
  selected,
  count,
  max,
  onToggle,
  disabled,
}: {
  selected: Set<string>;
  count: number;
  max: number;
  onToggle: (label: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    searchInputRef.current?.focus({ preventScroll: true });
  }, []);

  const groupedFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(CATEGORIES_BY_DOMAIN)
      .map(([domain, items]) => {
        const filtered = q
          ? items.filter((it) => it.label.toLowerCase().includes(q))
          : items;
        return [domain, filtered] as const;
      })
      .filter(([, items]) => items.length > 0);
  }, [query]);

  const totalMatches = groupedFiltered.reduce((n, [, items]) => n + items.length, 0);
  const atMax = count >= max;

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-md border bg-background">
      <div className="flex items-center gap-2 border-b px-3 py-2.5">
        <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search categories…"
          aria-label="Search categories"
          className="flex-1 bg-transparent text-xs placeholder:text-muted-foreground/70 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
      <div className="max-h-[260px] overflow-y-auto overscroll-contain">
        {totalMatches === 0 && (
          <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">
            No categories match &ldquo;{query}&rdquo;.
          </div>
        )}
        {groupedFiltered.map(([domain, items]) => (
          <div key={domain} className="py-1.5">
            <div className="px-3 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
              {domain}
            </div>
            {items.map((it) => {
              const isSelected = selected.has(it.label);
              const blocked = disabled || (!isSelected && atMax);
              return (
                <button
                  key={it.slug}
                  type="button"
                  onClick={() => onToggle(it.label)}
                  disabled={blocked}
                  aria-pressed={isSelected}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors ${
                    isSelected
                      ? 'bg-muted/50 text-foreground font-medium'
                      : blocked
                        ? 'text-muted-foreground/40 cursor-not-allowed'
                        : 'text-foreground hover:bg-muted/30'
                  }`}
                >
                  <span className="truncate">{it.label}</span>
                  {isSelected && (
                    <Check className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={3} />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t px-3 py-2 text-[10px] text-muted-foreground">
        <span>
          {count} / {max} selected
        </span>
        {atMax && <span className="text-amber-600 dark:text-amber-400">at limit</span>}
      </div>
    </div>
  );
}
