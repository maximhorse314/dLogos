'use client';

import React from 'react';
import { RowListEditor } from './RowListEditor';
import { AutoGrowTextarea } from '@/components/admin/manage/fields/AutoGrowTextarea';
import { LabeledField } from '@/components/admin/manage/fields/LabeledField';
import { SelectField } from '@/components/admin/manage/fields/SelectField';
import { TagChipsField } from '@/components/admin/manage/fields/TagChipsField';
import { TextBlockField } from '@/components/admin/manage/fields/TextBlockField';
import { TimestampField } from '@/components/admin/manage/fields/TimestampField';
import { TAXONOMY_CAPS } from '@/constants/taxonomy';
import {
  FeaturedChapterSchema,
  FeaturedClaimSchema,
  FeaturedTakeawaySchema,
  type FeaturedBreakdownRow,
  type FeaturedChapter,
  type FeaturedClaim,
  type FeaturedTakeaway,
} from '@/schemas/featuredEpisode';

/**
 * One featured episode's breakdown, under its pick in the Featured Episode section — the
 * "episode in 30 seconds" summary, and its takeaways, chapters and fact-checked claims,
 * each a list the admin can add to, edit, reorder and delete from. Saving replaces the
 * episode's breakdown with what is here.
 *
 * Loaded list rows carry a local `id` ("t0", "c3", …) only so RowListEditor shows them
 * as existing rows; the save ignores it (rows are re-inserted in order).
 */

// A nested row as the editor holds it: the saved shape plus the editor's markers.
type Local<T> = T & { id?: string; _deleted?: boolean };

const VERDICTS = [
  { value: 'verified', label: 'Verified' },
  { value: 'context', label: 'Needs context' },
  { value: 'disputed', label: 'Disputed' },
];

const TAKEAWAY_MAX_TAGS = TAXONOMY_CAPS.topic.maxTags;

function Heading({ children, count }: { children: React.ReactNode; count: number }) {
  return (
    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      {children} <span className="font-normal tabular-nums text-muted-foreground/70">· {count}</span>
    </span>
  );
}

const live = <T,>(rows: Local<T>[]) => rows.filter((r) => !r._deleted).length;

/** A blank row per list, and its Add label — used here and by the section footer. */
export const BREAKDOWN_LISTS = {
  takeaways: { label: 'Add takeaway', blank: (): FeaturedTakeaway => ({ text: '', tags: [], start_ms: null }) },
  chapters: { label: 'Add chapter', blank: (): FeaturedChapter => ({ title: '', start_ms: -1 }) },
  // An editor's claim is stamped "admin", so the page never credits the model with it.
  claims: {
    label: 'Add claim',
    blank: (): FeaturedClaim => ({ claim: '', verdict: 'context', explanation: '', source_name: null, source_url: null, start_ms: null, model: 'admin' }),
  },
} as const;

export function FeaturedBreakdownEditor({
  row,
  onChange,
  disabled,
  hideAdd,
}: {
  row: FeaturedBreakdownRow;
  onChange: (next: FeaturedBreakdownRow) => void;
  disabled?: boolean;
  /** The section footer carries the Add buttons. */
  hideAdd?: boolean;
}) {
  const patch = (next: Partial<FeaturedBreakdownRow>) => onChange({ ...row, ...next });
  const takeaways = row.takeaways as Local<FeaturedTakeaway>[];
  const chapters = row.chapters as Local<FeaturedChapter>[];
  const claims = row.claims as Local<FeaturedClaim>[];
  return (
    <div className="space-y-5">
      <TextBlockField
        label="The episode in 30 seconds"
        hint="AI summary — shown on the episode and podcast pages"
        value={row.ai_summary}
        onChange={(ai_summary) => patch({ ai_summary })}
        placeholder="A short summary of the episode…"
        minHeight={80}
        disabled={disabled}
      />

      <section className="space-y-2">
        <Heading count={live(takeaways)}>Key takeaways</Heading>
        <RowListEditor<Local<FeaturedTakeaway>>
          items={takeaways}
          onChange={(next) => patch({ takeaways: next })}
          rowSchema={FeaturedTakeawaySchema}
          disabled={disabled}
          showOrderControls
          pageSize={0}
          emptyMessage="No takeaways."
          onAddRow={BREAKDOWN_LISTS.takeaways.blank}
          addLabel={BREAKDOWN_LISTS.takeaways.label}
          hideInternalAdd={hideAdd}
          renderRow={(t, _i, onItemChange) => (
            <div className="space-y-3">
              <LabeledField label="Takeaway" name="text">
                <AutoGrowTextarea
                  value={t.text}
                  onChange={(text) => onItemChange({ ...t, text })}
                  disabled={disabled}
                  placeholder="One key point from the episode…"
                  className="text-xs"
                />
              </LabeledField>
              <div className="flex flex-wrap items-start gap-4">
                <LabeledField label="At" name="start_ms">
                  <TimestampField optional value={t.start_ms} onChange={(start_ms) => onItemChange({ ...t, start_ms })} disabled={disabled} />
                </LabeledField>
                <LabeledField label="Tags" className="min-w-0 flex-1">
                  <TagChipsField values={t.tags} onChange={(tags) => onItemChange({ ...t, tags })} disabled={disabled} max={TAKEAWAY_MAX_TAGS} />
                </LabeledField>
              </div>
            </div>
          )}
        />
      </section>

      <section className="space-y-2">
        <Heading count={live(chapters)}>Chapters</Heading>
        <RowListEditor<Local<FeaturedChapter>>
          items={chapters}
          onChange={(next) => patch({ chapters: next })}
          rowSchema={FeaturedChapterSchema}
          disabled={disabled}
          pageSize={0}
          emptyMessage="No chapters."
          onAddRow={BREAKDOWN_LISTS.chapters.blank}
          addLabel={BREAKDOWN_LISTS.chapters.label}
          hideInternalAdd={hideAdd}
          renderRow={(c, _i, onItemChange) => (
            <div className="flex items-start gap-3">
              <LabeledField label="At" name="start_ms">
                <TimestampField
                  value={c.start_ms < 0 ? null : c.start_ms}
                  onChange={(start_ms) => onItemChange({ ...c, start_ms: start_ms ?? -1 })}
                  disabled={disabled}
                />
              </LabeledField>
              <LabeledField label="Title" name="title" className="min-w-0 flex-1">
                <input
                  type="text"
                  value={c.title}
                  onChange={(e) => onItemChange({ ...c, title: e.target.value })}
                  disabled={disabled}
                  placeholder="Chapter title"
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              </LabeledField>
            </div>
          )}
        />
        <p className="text-[11px] text-muted-foreground">Chapters are saved in time order.</p>
      </section>

      <section className="space-y-2">
        <Heading count={live(claims)}>Claims, checked</Heading>
        <RowListEditor<Local<FeaturedClaim>>
          items={claims}
          onChange={(next) => patch({ claims: next })}
          rowSchema={FeaturedClaimSchema}
          disabled={disabled}
          showOrderControls
          pageSize={0}
          emptyMessage="No claims."
          onAddRow={BREAKDOWN_LISTS.claims.blank}
          addLabel={BREAKDOWN_LISTS.claims.label}
          hideInternalAdd={hideAdd}
          renderRow={(c, _i, onItemChange) => (
            <div className="space-y-3">
              <LabeledField label="Claim" name="claim">
                <AutoGrowTextarea
                  value={c.claim}
                  onChange={(claim) => onItemChange({ ...c, claim })}
                  disabled={disabled}
                  placeholder="What was said…"
                  className="text-xs"
                />
              </LabeledField>
              <div className="flex flex-wrap items-start gap-4">
                <div className="w-44">
                  <SelectField
                    label="Verdict"
                    value={c.verdict}
                    onChange={(verdict) => onItemChange({ ...c, verdict: verdict as FeaturedClaim['verdict'] })}
                    options={VERDICTS}
                    disabled={disabled}
                  />
                </div>
                <LabeledField label="At" name="start_ms">
                  <TimestampField optional value={c.start_ms} onChange={(start_ms) => onItemChange({ ...c, start_ms })} disabled={disabled} />
                </LabeledField>
              </div>
              <LabeledField label="Explanation" name="explanation">
                <AutoGrowTextarea
                  value={c.explanation}
                  onChange={(explanation) => onItemChange({ ...c, explanation })}
                  disabled={disabled}
                  placeholder="Why this verdict…"
                  className="text-xs"
                />
              </LabeledField>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <LabeledField label="Source name" name="source_name">
                  <input
                    type="text"
                    value={c.source_name ?? ''}
                    onChange={(e) => onItemChange({ ...c, source_name: e.target.value || null })}
                    disabled={disabled}
                    placeholder="e.g. Nature"
                    className="h-8 w-full rounded-md border bg-background px-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  />
                </LabeledField>
                <LabeledField label="Source URL" name="source_url">
                  <input
                    type="url"
                    value={c.source_url ?? ''}
                    onChange={(e) => onItemChange({ ...c, source_url: e.target.value.trim() || null })}
                    disabled={disabled}
                    placeholder="https://…"
                    className="h-8 w-full rounded-md border bg-background px-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  />
                </LabeledField>
              </div>
            </div>
          )}
        />
      </section>
    </div>
  );
}
