'use client';
// components/admin/ui/primitives/SectionCard.Review.tsx
import React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { AlertCircle, ChevronDown, Copy, Info } from 'lucide-react';
import { toast } from 'sonner';
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip';
import { copyText } from '@/utils/clipboard';
import { SectionCard } from './SectionCard';

/**
 * A section-level FAILURE (generation / save / on-demand error) — distinct from
 * per-row zod `errors`. Rendered as the canonical COPY-ERROR BUTTON in the header,
 * IDENTICALLY in the seed Review step and the Manage modal (one primitive, no
 * drift): an icon button that copies the full technical `detail` on click and
 * shows the admin-friendly `message` on hover (tooltip). The friendly message is
 * also surfaced via sonner when the failure occurs (the modals do that). We do
 * NOT print the message inline as a text pill. The caller supplies both strings
 * pre-formatted, so this primitive stays decoupled from the error utilities.
 */
export interface SectionFailure {
  /** Admin-friendly message — shown in the hover tooltip. */
  message: string;
  /** Full technical detail — copied to the clipboard on click. */
  clipboardText: string;
}

export interface SectionCardReviewProps {
  value: string;
  title: React.ReactNode;
  status?: React.ReactNode;
  /**
   * Per-row zod validation issues (each ideally prefixed with its row, e.g.
   * "Row 2 · url: …"). Rendered as a single info icon in the header; hover shows
   * them all (so errors on a paginated/collapsed row are still discoverable),
   * click copies the full list. NOTE: section-level FAILURES go through `failure`,
   * not here.
   */
  errors?: string[];
  /** Section-level generation/save/seed failure — the copy-error pill. */
  failure?: SectionFailure;
  addActions?: React.ReactNode;
  footerRight?: React.ReactNode;
  disabled?: boolean;
  children: React.ReactNode;
}

export function SectionCardReview({
  value, title, status, errors, failure, addActions, footerRight, disabled = false, children,
}: SectionCardReviewProps) {
  const hasErrors = !!errors && errors.length > 0;
  const header = (
    <AccordionPrimitive.Header className="m-0 flex items-center pr-3 hover:bg-muted/30 transition-colors">
      <AccordionPrimitive.Trigger
        disabled={disabled}
        className="group flex flex-1 items-center gap-3 px-5 py-4 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-ring min-w-0 disabled:cursor-not-allowed"
      >
        <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
        <span className="min-w-0 flex-1 text-sm font-semibold truncate">{title}</span>
      </AccordionPrimitive.Trigger>
      {/* Status + error-info sit as a sibling of the trigger so the buttons
          inside aren't button-in-button (invalid HTML) and clicking them
          doesn't also toggle the accordion. */}
      <span className="flex items-center gap-2 shrink-0">
        {status}
        {failure && (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Copy error details"
                  onClick={(e) => {
                    e.stopPropagation();
                    void copyText(failure.clipboardText).then((ok) =>
                      ok ? toast.success('Error copied') : toast.error('Could not copy to clipboard'),
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-destructive/10 text-destructive px-2 py-0.5 text-[11px] font-medium hover:bg-destructive/20 transition-colors shrink-0"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <Copy className="w-3 h-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6} className="max-w-sm">
                {failure.message}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        {hasErrors && (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={`${errors!.length} issue${errors!.length === 1 ? '' : 's'} — click to copy`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void copyText(errors!.join('\n')).then(
                      (ok) => (ok ? toast.success('Errors copied') : toast.error('Could not copy')),
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-destructive/10 text-destructive px-2 py-0.5 text-[11px] font-medium hover:bg-destructive/20 transition-colors shrink-0"
                >
                  <Info className="w-3.5 h-3.5" />
                  {errors!.length}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6} className="max-w-sm">
                <div className="space-y-0.5 text-xs">
                  {errors!.slice(0, 12).map((m, i) => (
                    <div key={i} className="whitespace-pre-wrap">{m}</div>
                  ))}
                  {errors!.length > 12 && (
                    <div className="text-muted-foreground">+{errors!.length - 12} more…</div>
                  )}
                  <div className="pt-1 text-[10px] text-muted-foreground/80">Click the icon to copy all</div>
                </div>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </span>
    </AccordionPrimitive.Header>
  );

  const footer = (addActions || footerRight) ? (
    <div className="flex items-center justify-between gap-3 bg-muted/20 px-5 py-3">
      <div className="flex items-center gap-2 flex-wrap">{addActions}</div>
      <div className="flex items-center gap-2">{footerRight}</div>
    </div>
  ) : undefined;

  return (
    <SectionCard value={value} disabled={disabled} header={header} footer={footer}>
      {children}
    </SectionCard>
  );
}
