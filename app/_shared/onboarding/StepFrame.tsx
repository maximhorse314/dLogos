"use client";

import React from "react";
import { ChevronLeft, X } from "lucide-react";
import { cn } from "@/utils/utils";
import { IconButton } from "./ui";

/**
 * The frame every onboarding step sits in, phone to desktop: a header that stays put (back, where the fan
 * is, close), a body that scrolls, and for the pickers a footer pinned to the bottom with the picks and
 * Continue. Each part keeps clear of the notch and the home indicator.
 */

export function FrameHeader({
  onBack,
  backLabel = "Back",
  onClose,
  closeLabel = "Exit onboarding",
  children,
}: {
  onBack?: () => void;
  backLabel?: string;
  onClose?: () => void;
  closeLabel?: string;
  /** The middle: the step progress, the logo, or a label. */
  children?: React.ReactNode;
}) {
  return (
    <div
      className="relative z-20 grid shrink-0 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] sm:px-6 sm:pt-5"
      data-onboarding-header
    >
      <div>
        {onBack && (
          <IconButton onClick={onBack} aria-label={backLabel} data-onboarding-back>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </IconButton>
        )}
      </div>
      <div className="flex min-w-0 items-center justify-center">{children}</div>
      <div>
        {onClose && (
          <IconButton onClick={onClose} aria-label={closeLabel}>
            <X className="h-5 w-5" aria-hidden />
          </IconButton>
        )}
      </div>
    </div>
  );
}

/** The step's scrolling middle. `centered` sets short content in the middle of the screen. */
export function StepBody({
  children,
  className,
  centered = false,
}: {
  children: React.ReactNode;
  className?: string;
  centered?: boolean;
}) {
  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]" data-onboarding-scroll>
      <div className={cn("mx-auto flex min-h-full w-full flex-col px-5 sm:px-6", centered && "justify-center", className)}>{children}</div>
    </div>
  );
}

/** The pinned bottom bar: what is picked so far, and the way on. */
export function StepFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className="relative z-20 shrink-0 border-t border-white/[0.07] bg-[#09090b]/85 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-6 sm:pb-[max(16px,env(safe-area-inset-bottom))] sm:pt-4"
      data-onboarding-footer
    >
      <div className={cn("mx-auto flex w-full items-center gap-3", className)}>{children}</div>
    </div>
  );
}
