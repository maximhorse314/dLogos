'use client';
// components/admin/ui/primitives/FullScreenModal.tsx
//
// Generic full-screen admin modal: the AdminFullScreenShell chrome plus an
// optional headless, controlled stepper. Single-step (or no steps) shows the
// title only; multi-step renders step-progress pills in the header. The footer
// is the current step's `footer` (a descriptor or a render-fn). Body is the
// caller-rendered current-step content.

import React from 'react';
import { X, Check } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';

export interface FooterButton {
  label: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  variant?: 'default' | 'ghost' | 'outline';
}

// Shared motion for footer buttons (both the StandardFooter primitive below and
// SeedingModal's custom render-fn footers import this) so every modal's footer
// CTA gets the same hover/press feedback — a subtle lift + shadow on hover, a
// press-down on active. `transition-all` layers on top of the Button's own
// `transition-colors`. Disabled buttons get pointer-events:none from the Button
// variant, so the transform never fires while disabled.
export const FOOTER_BUTTON_MOTION =
  'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98]';
export interface FooterDescriptor {
  secondary?: FooterButton;
  status?: React.ReactNode;
  primary?: FooterButton;
}
export interface StepNav {
  index: number; total: number;
  next(): void; back(): void; goTo(i: number): void;
}
export interface FullScreenModalStep {
  id: string;
  title: string;
  canAdvance?: boolean;
  footer?: FooterDescriptor | ((nav: StepNav) => React.ReactNode);
}
export interface FullScreenModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  closeBlocked?: boolean;
  closeBlockedMessage?: string;
  steps?: FullScreenModalStep[];
  currentStepIndex?: number;
  onStepChange?: (i: number) => void;
  children: React.ReactNode;
}

function StepProgress({ steps, current }: { steps: FullScreenModalStep[]; current: number }) {
  return (
    <div className="hidden sm:flex items-center gap-3 text-xs font-normal">
      {steps.map((s, i) => {
        const isDone = i < current;
        const isActive = i === current;
        // No outer pill. Current step = bold foreground (black in light / white in
        // dark); completed = green; upcoming = muted.
        const labelCls = isActive
          ? 'text-foreground font-bold'
          : isDone
            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
            : 'text-muted-foreground/60 font-normal';
        const numCls = isActive
          ? 'border border-foreground text-foreground'
          : isDone
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
            : 'border border-muted-foreground/30';
        return (
          <React.Fragment key={s.id}>
            <div className={`flex items-center gap-2 transition-colors ${labelCls}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${numCls}`}>
                {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : i + 1}
              </span>
              <span>{s.title}</span>
            </div>
            {i < steps.length - 1 && (
              <span className={`h-px w-8 ${isDone ? 'bg-emerald-500/40' : 'bg-border'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function StandardFooter({ d }: { d: FooterDescriptor }) {
  const render = (b: FooterButton) => (
    <Button
      variant={b.variant ?? 'default'}
      onClick={b.onClick}
      disabled={b.disabled}
      title={b.title}
      className={FOOTER_BUTTON_MOTION}
    >
      {b.label}
    </Button>
  );
  return (
    <div className="max-w-5xl mx-auto w-full px-6 py-4 flex items-center justify-between gap-3">
      {d.secondary ? render(d.secondary) : <span />}
      {d.status}
      {d.primary ? render(d.primary) : <span />}
    </div>
  );
}

export function FullScreenModal({
  open, onClose, title,
  closeBlocked = false,
  closeBlockedMessage = 'Action in progress — cannot close',
  steps, currentStepIndex = 0, onStepChange, children,
}: FullScreenModalProps) {
  const multiStep = (steps?.length ?? 0) > 1;
  const current = steps?.[currentStepIndex];
  const nav: StepNav = {
    index: currentStepIndex,
    total: steps?.length ?? 0,
    next: () => onStepChange?.(Math.min(currentStepIndex + 1, (steps?.length ?? 1) - 1)),
    back: () => onStepChange?.(Math.max(currentStepIndex - 1, 0)),
    goTo: (i) => onStepChange?.(i),
  };
  const footerNode = current?.footer
    ? (typeof current.footer === 'function'
        ? current.footer(nav)
        : <StandardFooter d={current.footer} />)
    : null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) return; if (closeBlocked) return; onClose(); }}>
      <DialogContent
        closeButtonClassName="hidden"
        onPointerDown={(ev) => ev.stopPropagation()}
        // NOTE: do NOT stopPropagation on pointermove — it killed framer-motion
        // drag-to-reorder (React delegates handlers at the root, so stopping here
        // prevents framer's window pointermove listener from ever firing).
        onMouseDown={(ev) => ev.stopPropagation()}
        onMouseMove={(ev) => ev.stopPropagation()}
        onClick={(ev) => ev.stopPropagation()}
        onFocus={(ev) => ev.stopPropagation()}
        onBlur={(ev) => ev.stopPropagation()}
        onEscapeKeyDown={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        onPointerDownOutside={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        onInteractOutside={(ev) => { if (closeBlocked) ev.preventDefault(); }}
        className="left-0 top-0 translate-x-0 translate-y-0 w-screen h-screen max-w-none max-h-none rounded-none border-0 p-0 flex flex-col overflow-hidden bg-muted dark:bg-background gap-0"
      >
        <DialogHeader className="relative border-b bg-background/80 backdrop-blur-sm shrink-0 space-y-0">
          <div className="max-w-5xl mx-auto w-full px-6 py-5 pr-20 sm:pr-24">
            <DialogTitle className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-base font-semibold min-w-0">
                {typeof title === 'string' ? <span className="truncate">{title}</span> : title}
              </span>
              {multiStep && steps && <StepProgress steps={steps} current={currentStepIndex} />}
            </DialogTitle>
          </div>
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => { if (closeBlocked) return; onClose(); }}
                  className="absolute right-4 sm:right-6 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled=true]:opacity-30 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:hover:bg-transparent data-[disabled=true]:hover:text-muted-foreground"
                  aria-label="Close"
                  data-disabled={closeBlocked || undefined}
                >
                  <X className="w-5 h-5" strokeWidth={2.25} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6}>
                {closeBlocked ? closeBlockedMessage : 'Close'}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col">{children}</div>

        {footerNode && (
          <div className="border-t bg-background/80 backdrop-blur-sm shrink-0">{footerNode}</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
