// components/admin/seeding/SeedingModal.tsx
//
// Always full-screen Dialog. Three steps (Configure → Generate → Review),
// each its own component under ./steps. All state + handlers live in
// useSeedingFlow; this file is the shell: header, step dispatch, and footer.
//
// On save success, handleClose reloads the page. No onSuccess callback.

'use client';

import React from 'react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { FullScreenModal, FOOTER_BUTTON_MOTION, type FullScreenModalStep } from '@/components/admin/ui/primitives/FullScreenModal';
import { ModalEntityTitle } from '@/components/admin/ui/primitives/ModalEntityTitle';
import { useSeedingFlow, type SeedingModalProps } from './useSeedingFlow';
import { ConfigureStep } from './steps/ConfigureStep';
import { GenerateStep } from './steps/GenerateStep';
import { ReviewStep } from './steps/ReviewStep';

export type { SeedingModalProps } from './useSeedingFlow';

export function SeedingModal(props: SeedingModalProps) {
  const flow = useSeedingFlow(props);
  const {
    step, hasMissingSetup, missingSetupMessage, selected, startedJobCount,
    saveCompleted, savedCount, failedCount, reviewableCount, isSaving,
    hasSubmittedSave,
    runAllGenerate, runAllApply, handleClose, handleShellClose,
    closeBlocked, closeBlockedMessage,
  } = flow;

  // Header title node — "Nominee × Podcast" (nomination) or "Podcast" (podcast
  // surface). No "Seed" verb (the step heading states the mode). Shares
  // ModalEntityTitle with the Manage modal so the two headers read identically.
  const titleNode = (
    <ModalEntityTitle
      nomineeName={props.surface === 'nomination' ? props.context.nominee_name : null}
      podcastName={props.context.podcast_name}
    />
  );

  // Three steps — FullScreenModal renders the step-progress pills in the
  // header. Each step's footer is a render-fn returning the exact JSX that
  // was previously in shellFooter's per-step branches.
  const steps: FullScreenModalStep[] = [
    {
      id: 'configure',
      title: 'Configure',
      footer: () => (
        <div className="max-w-5xl mx-auto w-full px-6 py-4 flex items-center justify-between gap-3">
          <Button
            variant="ghost"
            onClick={() => props.onOpenChange(false)}
            disabled={closeBlocked}
            title={closeBlocked ? 'Save the seed first — closing is disabled until then' : undefined}
            className={FOOTER_BUTTON_MOTION}
          >
            Cancel
          </Button>
          <div className="flex items-center gap-5">
            <Button
              onClick={runAllGenerate}
              disabled={selected.size === 0 || hasMissingSetup}
              title={missingSetupMessage ?? undefined}
              className={FOOTER_BUTTON_MOTION}
            >
              Generate {selected.size} section{selected.size === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      ),
    },
    {
      id: 'seeding',
      title: 'Seeding',
      footer: () => (
        <div className="max-w-5xl mx-auto w-full px-6 py-4 flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5 mx-auto">
            <Loader2 className="w-3 h-3 animate-spin" />
            Generating sections in parallel…
          </span>
        </div>
      ),
    },
    {
      id: 'review',
      title: 'Review',
      footer: () => (
        <div className="max-w-5xl mx-auto w-full px-6 py-4 flex items-center justify-between gap-3">
          {saveCompleted && (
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
                {savedCount === 0 && failedCount === 0 && 'Done'}
              </span>
              <Button onClick={handleClose} className={FOOTER_BUTTON_MOTION}>Close</Button>
            </>
          )}
          {/* Pre-save review footer. When at least one section generated OK, show
              Save (it saves only the good ones). When every section failed there's
              nothing to save — show Close instead of a dead disabled Save button so
              the admin isn't trapped (close is unblocked for this case too). */}
          {!saveCompleted && reviewableCount > 0 && (
            <Button
              onClick={runAllApply}
              disabled={isSaving || (hasSubmittedSave && !saveCompleted)}
              className={`ml-auto gap-1.5 ${FOOTER_BUTTON_MOTION}`}
            >
              {isSaving ? (
                <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
              ) : (
                <><Check className="w-4 h-4" strokeWidth={3} />Save {reviewableCount} section{reviewableCount === 1 ? '' : 's'}</>
              )}
            </Button>
          )}
          {!saveCompleted && reviewableCount === 0 && (
            <div className="ml-auto flex items-center gap-3">
              {startedJobCount > 0 ? (
                <span className="text-sm text-muted-foreground">Started — nothing to review</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-sm text-destructive">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Nothing to save — all sections failed
                </span>
              )}
              <Button variant="outline" onClick={handleShellClose} className={FOOTER_BUTTON_MOTION}>Close</Button>
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <FullScreenModal
      open
      onClose={handleShellClose}
      title={titleNode}
      closeBlocked={closeBlocked}
      closeBlockedMessage={closeBlockedMessage}
      steps={steps}
      currentStepIndex={step - 1}
      onStepChange={() => { /* flow drives step transitions internally */ }}
    >
      {/* Body */}
      {/* Suppress focus rings on the Radix viewport — clicking inside the
          generating-step empty area would otherwise focus the scroll
          viewport and the browser's focus outline showed as white lines
          on the modal's left/right edges. */}
      <ScrollArea className="flex-1 min-h-0 [&>[data-radix-scroll-area-viewport]]:outline-none [&>[data-radix-scroll-area-viewport]]:focus:outline-none [&>[data-radix-scroll-area-viewport]]:focus-visible:outline-none">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-10 sm:py-12">
          {step === 1 && <ConfigureStep flow={flow} />}
          {step === 2 && <GenerateStep flow={flow} />}
          {step === 3 && <ReviewStep flow={flow} />}
        </div>
      </ScrollArea>
    </FullScreenModal>
  );
}
