'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Trash2 } from 'lucide-react';
// (RotateCcw not needed — restore uses a text button, matching RowListEditor.)
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { UrlField } from '@/components/admin/manage/fields/UrlField';
import type { ReviewProps } from '@/components/admin/manage/types';
import { WhyThisMattersSourceSchema } from '@/schemas/seeding';
import { getRowErrors } from '@/utils/admin/validateRows';

// Body floor / cap match the transcript textarea so the editor feels
// consistent across the modal.
const BODY_MIN_HEIGHT = 120;
const BODY_MAX_HEIGHT = 360;

// `_deleted` marks a source the admin removed but can still restore (soft-delete,
// mirroring RowListEditor). Soft-deleted sources are dropped on save + skipped by
// validation.
export type Source = { title: string; url: string; _deleted?: boolean };

export type WhyThisMattersItem = {
  why_this_matters: string;
  sources: Source[];
};

function normalize(items: unknown[]): WhyThisMattersItem {
  const first = (items[0] ?? {}) as Partial<WhyThisMattersItem> & { content?: string };
  // Backwards-compat: legacy callers may have stored just `{ content }`
  // string. Treat it as the body, no sources.
  const body =
    typeof first.why_this_matters === 'string'
      ? first.why_this_matters
      : typeof first.content === 'string'
        ? first.content
        : '';
  const sources = Array.isArray(first.sources)
    ? first.sources
        .map((s) => s as Partial<Source>)
        .map((s) => ({
          title: typeof s.title === 'string' ? s.title : '',
          url: typeof s.url === 'string' ? s.url : '',
          ...(s._deleted ? { _deleted: true } : {}),
        }))
    : [];
  return { why_this_matters: body, sources };
}

export function WhyThisMattersReview(props: ReviewProps<WhyThisMattersItem>) {
  const value = normalize(props.items as unknown[]);

  // Validate the single item against the section's rowSchema (WhyThisMattersSchema)
  // for the body, and each source against the source schema for per-row field
  // errors. Only surface once the admin has started (a fully-empty item is "no
  // content yet", not an error).
  const started = value.why_this_matters.trim().length > 0 || value.sources.length > 0;
  const rowErrors = props.rowSchema && started ? getRowErrors(props.rowSchema, value) : null;
  const bodyError = rowErrors?.why_this_matters;

  const commit = (next: WhyThisMattersItem) => {
    if (!next.why_this_matters.trim() && next.sources.length === 0) {
      props.onChange([]);
      return;
    }
    props.onChange([next]);
  };

  const setBody = (body: string) => commit({ ...value, why_this_matters: body });
  const setSources = (sources: Source[]) => commit({ ...value, sources });

  const replaceSourceAt = (idx: number, src: Source) => {
    const next = value.sources.slice();
    next[idx] = src;
    setSources(next);
  };
  // Soft-delete (restorable) rather than hard-remove, so the admin gets the same
  // "Restore" affordance as the row editors.
  const removeSourceAt = (idx: number) =>
    replaceSourceAt(idx, { ...value.sources[idx], _deleted: true });
  const restoreSourceAt = (idx: number) =>
    replaceSourceAt(idx, { ...value.sources[idx], _deleted: false });

  return (
    // Two stacked rounded cards: body, then sources. The section footer
    // (rendered by SeedingModal) hosts the Add-source button.
    <div className="space-y-3">
      {/* Body card */}
      <div className="rounded-xl border bg-card p-5">
        <LabeledField label="Body" hint="150–220 words, ends with a CTA" error={bodyError}>
          <AutoGrowTextarea
            value={value.why_this_matters}
            onChange={setBody}
            disabled={props.disabled}
            placeholder="Edit the generated narrative…"
            minHeight={BODY_MIN_HEIGHT}
            maxHeight={BODY_MAX_HEIGHT}
            className="text-sm"
          />
        </LabeledField>
      </div>

      {/* Sources card — header + each source row separated by dividers */}
      <div className="rounded-xl border bg-card overflow-hidden divide-y">
        <div className="px-5 py-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Sources
          </span>
        </div>
        {value.sources.length === 0 ? (
          <div className="px-5 py-6 text-center">
            <p className="text-xs text-muted-foreground italic">No sources cited.</p>
          </div>
        ) : (
          value.sources.map((src, idx) => {
            const isDeleted = !!src._deleted;
            // Deleted sources COLLAPSE to a compact muted row with Restore (no
            // editable fields) — matching the row editors' soft-delete, instead of
            // showing disabled inputs.
            if (isDeleted) {
              return (
                <div key={idx} className="flex items-center justify-between gap-4 px-5 py-3 opacity-60">
                  <span className="text-xs text-muted-foreground line-through truncate">
                    {src.title || src.url || 'Source'}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => restoreSourceAt(idx)}
                    disabled={props.disabled}
                    className="h-7 px-2 rounded-md text-xs shrink-0"
                  >
                    Restore
                  </Button>
                </div>
              );
            }
            const srcErr = getRowErrors(WhyThisMattersSourceSchema, src);
            return (
            // data-row-new lets the modal scroll the just-added source into view.
            <div key={idx} data-row-new className="flex items-start gap-4 px-5 py-4">
              <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <LabeledField label="Title" error={srcErr?.title}>
                  <Input
                    value={src.title}
                    onChange={(e) => replaceSourceAt(idx, { ...src, title: e.target.value })}
                    disabled={props.disabled}
                    placeholder="Short source title…"
                    className="h-8 text-xs"
                  />
                </LabeledField>
                <UrlField
                  label="URL"
                  error={srcErr?.url}
                  value={src.url}
                  onChange={(v) => replaceSourceAt(idx, { ...src, url: v })}
                  disabled={props.disabled}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => removeSourceAt(idx)}
                disabled={props.disabled}
                className="h-7 w-7 p-0 rounded-md text-destructive hover:text-destructive hover:bg-destructive/10 mt-5"
                title="Delete source"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
}
