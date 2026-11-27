'use client';

// Step 2 — parallel generation status. One row per selected section.

import React from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { JobRunRow, PulsingStatus, formatElapsed, formatTokens } from '../_presentational';
import type { SeedingFlow } from '../useSeedingFlow';

export function GenerateStep({ flow }: { flow: SeedingFlow }) {
  const { sections, selected, sectionState, jobStatus } = flow;
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="text-xl font-semibold tracking-tight">Generating</h2>
        <p className="text-sm text-muted-foreground">
          Sections are generated in parallel. You&apos;ll be able to review each draft on the next step.
        </p>
      </div>
      <div className="rounded-xl border bg-card shadow-sm divide-y">
        {sections.filter((s) => selected.has(s.id)).map((s) => {
          if (s.job) {
            const job = jobStatus[s.id];
            return job ? <JobRunRow key={s.id} label={s.label} status={job} startedMessage={s.job.startedMessage} /> : null;
          }
          const state = sectionState[s.id]?.generate;
          if (!state) return null;
          return (
            <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-4">
              <span className="text-sm font-medium">{s.label}</span>
              <span className="text-xs">
                {state.kind === 'running' && <PulsingStatus sectionId={s.id} />}
                {state.kind === 'ready' && (
                  // Info (time · tokens) sits to the LEFT; the status chip is the
                  // rightmost element — the same right-edge alignment ReviewStep
                  // uses, so status badges line up down the right of the modal.
                  <span className="inline-flex items-center gap-2">
                    {(state.elapsedMs || state.stats?.tokens_in || state.stats?.tokens_out) && (
                      <span className="text-muted-foreground tabular-nums">
                        {state.elapsedMs ? formatElapsed(state.elapsedMs) : ''}
                        {state.elapsedMs && (state.stats?.tokens_in || state.stats?.tokens_out) ? ' · ' : ''}
                        {state.stats?.tokens_in || state.stats?.tokens_out
                          ? `${formatTokens(state.stats.tokens_in)}↓ ${formatTokens(state.stats.tokens_out)}↑`
                          : ''}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 font-medium">
                      <Check className="w-3 h-3" strokeWidth={3} />
                      drafted{state.stats?.cached ? ' · cached' : ''}
                    </span>
                  </span>
                )}
                {state.kind === 'error' && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 text-destructive px-2 py-0.5 font-medium max-w-[60ch] truncate" title={state.message}>
                    <AlertCircle className="w-3 h-3" /> {state.message}
                  </span>
                )}
                {state.kind === 'idle' && <span className="text-muted-foreground/60">queued</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
