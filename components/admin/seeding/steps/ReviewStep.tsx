'use client';

// Step 3 — per-section review/edit + paste-from-Claude, then batched save.

import React from 'react';
import { Check } from 'lucide-react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { SectionEditorCard } from '@/components/admin/ui/shared/SectionEditorCard';
import { describeSeedError, seedErrorClipboardText } from '@/utils/seedErrors';
import { rowErrorMessages } from '@/utils/admin/validateRows';
// TODO(Phase 7): remove with utils/ai/* legacy stack
// import { PasteFromClaudeDrawer } from '@/components/admin/manage/paste/PasteFromClaudeDrawer';
import { JobRunRow, ShimmerText, formatElapsed, formatTokens } from '../_presentational';
import type { SeedingFlow } from '../useSeedingFlow';

export function ReviewStep({ flow }: { flow: SeedingFlow }) {
  const {
    sections, selected, sectionState, reviewOpenIds, setReviewOpenIds,
    drafts, setDrafts, isSaving,
    postAsDlogos, setPostAsDlogos, statusBySection,
    storedPrompts, promptsLoading, context, jobStatus,
  } = flow;
  // Background-job sections have nothing to review: one neutral line each, above the drafts.
  const jobRows = sections.filter((s) => s.job && selected.has(s.id) && jobStatus[s.id]);

  // Collapsing a section can leave its header scrolled out of view (the content
  // above/below reflows). When a section is collapsed (present before, absent
  // after), scroll its header back into view so the admin keeps their place.
  const handleAccordionChange = (next: string[]) => {
    const collapsed = reviewOpenIds.find((id) => !next.includes(id));
    setReviewOpenIds(next);
    if (!collapsed) return;
    // Wait a frame for the collapse to reflow before measuring/scrolling.
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-accordion-value="${collapsed}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="text-xl font-semibold tracking-tight">Review &amp; save</h2>
        <p className="text-sm text-muted-foreground">
          Edit the drafts below. Save commits everything to the database in one batch.
        </p>
      </div>
      {jobRows.length > 0 && (
        <div className="rounded-xl border bg-card shadow-sm divide-y">
          {jobRows.map((s) => (
            <JobRunRow key={s.id} label={s.label} status={jobStatus[s.id]} startedMessage={s.job!.startedMessage} />
          ))}
        </div>
      )}
      <AccordionPrimitive.Root
        type="multiple"
        value={reviewOpenIds}
        onValueChange={handleAccordionChange}
        className="space-y-4"
      >
        {sections.map((s) => {
          if (!selected.has(s.id)) return null;
          const state = sectionState[s.id]?.generate;
          if (!state) return null;
          const genErr = state.kind === 'error' ? state : undefined;
          // Per-section save status from useSectionSaves (new batched path)
          const saveJobState = statusBySection?.[s.id];
          const saveFailed = saveJobState?.status === 'failed';
          const saveSucceeded = saveJobState?.status === 'succeeded' || saveJobState?.status === 'noop';
          const saveRunning = saveJobState?.status === 'queued' || saveJobState?.status === 'running';
          const saveErrDetail = (saveFailed && saveJobState && 'error' in saveJobState)
            ? (saveJobState.error ?? 'Save job failed')
            : 'Save job failed';
          const hasError = !!genErr || saveFailed;
          // Admin-facing, informative one-liner for the pill tooltip.
          const errorSummary = describeSeedError(
            genErr ? genErr.message : (saveFailed ? 'Save failed' : undefined),
            genErr ? genErr.detail : (saveFailed ? saveErrDetail : undefined),
          );
          // Live zod row errors for this section — surfaced as the header info
          // icon (hover = list incl. row numbers, click = copy), so errors on a
          // collapsed/paginated row are discoverable. (Generation/save failures
          // keep their own pill below.)
          const zodErrors =
            s.review.rowSchema && state.kind === 'ready'
              ? rowErrorMessages(s.review.rowSchema, drafts[s.id] ?? [])
              : [];
          // A failed generation leaves nothing to review — keep the section
          // collapsed and non-expandable (no empty body to open into).
          // Per-section "time spent" — generation wall-clock (shown once ready).
          const genElapsed = state.kind === 'ready' ? formatElapsed(state.elapsedMs) : '';
          // Token usage from the worker's generation stats, shown beside the time.
          const genStats = state.kind === 'ready' ? state.stats : undefined;
          const genTokens =
            genStats && (genStats.tokens_in || genStats.tokens_out)
              ? `${formatTokens(genStats.tokens_in)}↓ ${formatTokens(genStats.tokens_out)}↑`
              : '';
          // Section-level failure (generation OR save) → the shared copy-error
          // button in the header (hover = friendly reason, click = copy full
          // detail). Friendly message is also toasted when the failure occurs.
          const failure = hasError
            ? {
                message: errorSummary,
                clipboardText: [
                  genErr ? seedErrorClipboardText(`${s.label} — generation`, genErr.message, genErr.detail) : '',
                  saveFailed ? seedErrorClipboardText(`${s.label} — save`, 'Save failed', saveErrDetail) : '',
                ].filter(Boolean).join('\n\n'),
              }
            : undefined;
          const statusNode = (
            <span className="flex items-center gap-2 shrink-0">
              {/* "Saving" pulsing text sits to the LEFT of the info chips;
                  chips/badges (time, tokens, saved) stay on the right. The
                  failure copy-error button is rendered by SectionCardReview. */}
              {saveRunning && (
                <span className="text-xs">
                  <ShimmerText>Saving</ShimmerText>
                </span>
              )}
              {genElapsed && !hasError && (
                <span
                  className="hidden sm:inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                  title="Time to generate this section"
                >
                  {genElapsed}
                </span>
              )}
              {genTokens && !hasError && (
                <span
                  className="hidden sm:inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
                  title="Tokens used (input ↓ / output ↑)"
                >
                  {genTokens}
                </span>
              )}
              {saveSucceeded && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-medium">
                  <Check className="w-3 h-3" strokeWidth={3} /> saved
                </span>
              )}
            </span>
          );
          return (
            <SectionEditorCard
              key={s.id}
              section={s}
              value={s.id}
              items={drafts[s.id] ?? []}
              onChange={(next) => setDrafts((prev) => ({ ...prev, [s.id]: next }))}
              disabled={isSaving}
              status={statusNode}
              errors={zodErrors}
              failure={failure}
              attributable={s.save.attributable}
              postAsDlogos={postAsDlogos[s.id] !== false}
              onPostAsDlogosChange={(on) => setPostAsDlogos((prev) => ({ ...prev, [s.id]: !!on }))}
              promptStored={storedPrompts[s.ai?.promptKey ?? '']}
              promptsLoading={promptsLoading}
              ctx={context}
              onApplyPastedRows={(rows) =>
                setDrafts((prev) => ({
                  ...prev,
                  // Single-item sections (why_this_matters carries its body
                  // + sources as one object) REPLACE; row lists append.
                  [s.id]: s.review.singleItem ? rows : [...(prev[s.id] ?? []), ...rows],
                }))
              }
              // ready → the Component (which shows its own empty state when the
              // draft is empty); error → the failure; otherwise (idle/running)
              // a skeleton — same body states as the manage modal, no blank band.
              phase={state.kind === 'ready' ? 'ready' : genErr ? 'error' : 'loading'}
              errorMessage={genErr ? describeSeedError(genErr.message, genErr.detail) : undefined}
            />
          );
        })}
      </AccordionPrimitive.Root>
    </div>
  );
}
