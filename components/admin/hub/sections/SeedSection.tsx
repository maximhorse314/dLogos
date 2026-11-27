"use client";
// components/admin/hub/sections/SeedSection.tsx
//
// The Seed rail section — the SeedingModal's Configure/Generate/Review steps,
// ported to live inside the Hub instead of a second full-screen dialog. Reuses
// useSeedingFlow and the three step components verbatim; only the shell
// (header, step-progress pills, footer's Cancel/Close) is dropped, since the
// Hub already has a header and the admin leaves by picking another rail item
// or closing the Hub, not by dismissing this section.
//
// closeBlocked and the reload-on-successful-save both move to the Hub level
// (HubFlowGuardContext) — this section just reports its own busy/saved state
// and lets AdminHubModal aggregate it, so switching away to another tab mid-
// generate doesn't lose anything (the section stays mounted, just hidden).
//
// The footer is reported to the parent (onFooterChange) instead of rendered
// inline: HubShell puts it OUTSIDE the scrollable main panel so it always
// spans the panel's full width and sits at its bottom, even when this
// section's content is shorter than the viewport (see HubShell.tsx).
//
// runAllGenerate/runAllApply are NOT in the footer effect's dependency array,
// on purpose: useSeedingFlow (via useSeedRunner -> useBatchJobs -> TanStack's
// useMutation) hands back a NEW function identity on every render, so
// depending on them directly re-fires the effect every render — which calls
// onFooterChange, which re-renders this section, which re-fires the effect —
// an infinite loop that starved the main thread badly enough that clicking a
// different rail tab never got a chance to actually repaint (it looked like
// "stuck showing Seed forever"). Latest-value refs sidestep it: the effect
// depends only on the primitives that change its RENDERED output, and calls
// through the ref for whichever function is current at click time.
import React, { useEffect, useRef } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FOOTER_BUTTON_MOTION } from "@/components/admin/ui/primitives/FullScreenModal";
import { useSeedingFlow } from "@/components/admin/seeding/useSeedingFlow";
import { ConfigureStep } from "@/components/admin/seeding/steps/ConfigureStep";
import { GenerateStep } from "@/components/admin/seeding/steps/GenerateStep";
import { ReviewStep } from "@/components/admin/seeding/steps/ReviewStep";
import { useHubFlowGuard } from "../HubFlowGuardContext";
import { useHubData } from "../HubDataSourceContext";
import { modalContextFor } from "./seedManageContext";
import type { HubEntity } from "../types";

export interface SeedSectionProps {
  entity: HubEntity;
  onFooterChange: (footer: React.ReactNode | null) => void;
}

export function SeedSection({ entity, onFooterChange }: SeedSectionProps) {
  const built = modalContextFor(entity);
  const { reportBusy, reportSaved } = useHubFlowGuard();
  // Prompts are shared by every podcast: only a dLogos admin edits them.
  const { viewer } = useHubData();

  // Guaranteed non-null: AdminHubModal only mounts this section once
  // seedAvailableFor(entity) is true, and that gate implies modalContextFor
  // resolves. Kept as a runtime check rather than a cast so a future drift
  // between the two fails loudly instead of crashing inside useSeedingFlow.
  if (!built) throw new Error("SeedSection mounted for an entity Seed is not available for");
  const { surface, context } = built;

  const flow = useSeedingFlow({ surface, context, onOpenChange: () => {} });
  const {
    step, setStep, hasMissingSetup, missingSetupMessage, selected, startedJobCount,
    saveCompleted, savedCount, failedCount, reviewableCount, isSaving,
    hasSubmittedSave, runAllGenerate, runAllApply,
    closeBlocked, closeBlockedMessage,
  } = flow;

  // Latest-value refs — see header comment. Assigning during render (not in an
  // effect) so the ref is already current by the time this render's JSX runs.
  const runAllGenerateRef = useRef(runAllGenerate);
  runAllGenerateRef.current = runAllGenerate;
  const runAllApplyRef = useRef(runAllApply);
  runAllApplyRef.current = runAllApply;

  useEffect(() => {
    reportBusy("seed", { blocked: closeBlocked, message: closeBlockedMessage });
    return () => reportBusy("seed", { blocked: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeBlocked, closeBlockedMessage]);

  useEffect(() => {
    // A started background job (the featured episode) has written too.
    if ((saveCompleted && savedCount > 0) || startedJobCount > 0) reportSaved("seed");
  }, [saveCompleted, savedCount, startedJobCount, reportSaved]);

  useEffect(() => {
    const footer = (
      <>
        {step === 1 && (
          <Button
            onClick={() => runAllGenerateRef.current()}
            disabled={selected.size === 0 || hasMissingSetup}
            title={missingSetupMessage ?? undefined}
            className={`ml-auto ${FOOTER_BUTTON_MOTION}`}
          >
            Generate {selected.size} section{selected.size === 1 ? "" : "s"}
          </Button>
        )}
        {step === 2 && (
          <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5 mx-auto">
            <Loader2 className="w-3 h-3 animate-spin" />
            Generating sections in parallel…
          </span>
        )}
        {step === 3 && saveCompleted && (
          <>
            <span className="text-sm text-muted-foreground">
              {savedCount > 0 && failedCount > 0 && (
                <>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">{savedCount} saved</span>
                  <span className="mx-2 text-muted-foreground/40">·</span>
                  <span className="font-medium text-destructive">{failedCount} failed</span>
                </>
              )}
              {savedCount > 0 && failedCount === 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" strokeWidth={3} />
                  Done — {savedCount} saved
                </span>
              )}
              {savedCount === 0 && failedCount > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Done — {failedCount} failed
                </span>
              )}
              {savedCount === 0 && failedCount === 0 && "Done"}
            </span>
            <Button variant="outline" onClick={() => setStep(1)} className={FOOTER_BUTTON_MOTION}>
              Seed more sections
            </Button>
          </>
        )}
        {step === 3 && !saveCompleted && reviewableCount > 0 && (
          <Button
            onClick={() => runAllApplyRef.current()}
            disabled={isSaving || (hasSubmittedSave && !saveCompleted)}
            className={`ml-auto gap-1.5 ${FOOTER_BUTTON_MOTION}`}
          >
            {isSaving ? (
              <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
            ) : (
              <><Check className="w-4 h-4" strokeWidth={3} />Save {reviewableCount} section{reviewableCount === 1 ? "" : "s"}</>
            )}
          </Button>
        )}
        {step === 3 && !saveCompleted && reviewableCount === 0 && (
          <div className="ml-auto flex items-center gap-3">
            {startedJobCount > 0 ? (
              <span className="text-sm text-muted-foreground">Started — nothing to review</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm text-destructive">
                <AlertCircle className="w-3.5 h-3.5" />
                Nothing to save — all sections failed
              </span>
            )}
            <Button variant="outline" onClick={() => setStep(1)} className={FOOTER_BUTTON_MOTION}>
              Back to Configure
            </Button>
          </div>
        )}
      </>
    );
    onFooterChange(footer);
    return () => onFooterChange(null);
  }, [
    step, setStep, selected.size, hasMissingSetup, missingSetupMessage, startedJobCount,
    saveCompleted, savedCount, failedCount, reviewableCount, isSaving, hasSubmittedSave,
    onFooterChange,
  ]);

  return (
    <section className="max-w-3xl mx-auto w-full px-1">
      {step === 1 && <ConfigureStep flow={flow} canEditPrompts={viewer === "admin"} />}
      {step === 2 && <GenerateStep flow={flow} />}
      {step === 3 && <ReviewStep flow={flow} />}
    </section>
  );
}
