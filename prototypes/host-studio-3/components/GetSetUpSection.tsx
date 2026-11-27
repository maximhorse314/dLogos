"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { GrowTab } from "./GrowTab";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface GetSetUpSectionProps {
  studio: StudioState;
  onReplayOnboarding: () => void;
  /** Passed through so an open checklist step can send you where it is done. */
  onNavigate: (t: StudioTabId) => void;
}

/**
 * v1's Grow tab, moved onto Overview as is. It is a one-time onboarding arc
 * rather than a weekly playbook, so it collapses: open while there is setup
 * left, foldable away once the host is done with it.
 */
export function GetSetUpSection({ studio, onReplayOnboarding, onNavigate }: GetSetUpSectionProps) {
  const remaining = studio.checklist.filter((c) => !c.done).length;
  const [open, setOpen] = useState(remaining > 0);

  return (
    <section
      data-get-set-up
      data-get-set-up-open={open ? "true" : "false"}
      className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
    >
      <button
        type="button"
        aria-expanded={open}
        data-get-set-up-toggle
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        <div className="min-w-0 flex-1">
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Get set up</span>
          <h3 className="font-author hs3-h-card mt-2 text-gray-900 dark:text-white">Set up once, use every week</h3>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {remaining > 0
              ? `${remaining} steps left, plus your team and the share kit.`
              : "Setup complete. Your team and the share kit live here."}
          </p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 flex-shrink-0 text-gray-400" />
        ) : (
          <ChevronDown className="h-4 w-4 flex-shrink-0 text-gray-400" />
        )}
      </button>

      {open && (
        <div className="border-t border-gray-100 px-5 py-6 dark:border-white/5">
          <GrowTab studio={studio} onReplayOnboarding={onReplayOnboarding} onNavigate={onNavigate} />
        </div>
      )}
    </section>
  );
}
