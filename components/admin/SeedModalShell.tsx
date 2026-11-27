"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { cn } from "@/utils/utils";

// ---------------------------------------------------------------------------
// SeedModalShell
// A custom portal-based modal that supports "minimize" — hiding visually while
// keeping children mounted (and thus preserving all component state).
// ---------------------------------------------------------------------------

interface SeedModalShellProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  children: React.ReactNode;
  className?: string;
}

export function SeedModalShell({
  open,
  minimized,
  onMinimize,
  children,
  className,
}: SeedModalShellProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Scroll lock while visible
  useEffect(() => {
    if (!open || minimized) {
      document.body.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [open, minimized]);

  // Escape → minimize (not close)
  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onMinimize();
      }
    },
    [onMinimize]
  );

  useEffect(() => {
    if (!open || minimized) return;
    document.addEventListener("keydown", handleEscape, true);
    return () => document.removeEventListener("keydown", handleEscape, true);
  }, [open, minimized, handleEscape]);

  if (!mounted || !open) return null;

  return createPortal(
    <>
      {/* Backdrop — click to minimize. Hidden (but DOM-present) when minimized so
          children stay mounted in the same React tree position. */}
      <div
        className={cn(
          "fixed inset-0 z-50 bg-background/80 backdrop-blur-sm",
          minimized && "hidden"
        )}
        onClick={onMinimize}
        aria-hidden="true"
      />

      {/* Dialog content — always in DOM while open, hidden via CSS when minimized.
          Keeping it in the same tree position ensures React never unmounts children,
          which preserves all hook state (useSeedPage, etc.). */}
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50",
          "flex flex-col gap-0 overflow-hidden",
          "border bg-background shadow-lg sm:rounded-lg",
          minimized && "hidden",
          className
        )}
      >
        {children}
      </div>
    </>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// SeedingFloatingButton
// Shown in the bottom-right when a seed modal is minimized. Clicking restores it.
// ---------------------------------------------------------------------------

interface SeedingFloatingButtonProps {
  title: string;
  subtitle: string;
  isRunning: boolean;
  hasError: boolean;
  onClick: () => void;
}

export function SeedingFloatingButton({
  title,
  subtitle,
  isRunning,
  hasError,
  onClick,
}: SeedingFloatingButtonProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  return createPortal(
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-6 right-6 z-[60] flex items-center gap-3 px-4 py-3 rounded-xl border bg-background shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer text-left"
    >
      {/* Status indicator */}
      <div className="shrink-0">
        {isRunning ? (
          <div className="w-5 h-5 rounded-full border-2 border-foreground/50 border-t-transparent animate-spin" />
        ) : hasError ? (
          <div className="w-5 h-5 rounded-full bg-destructive flex items-center justify-center">
            <span className="text-white text-xs font-bold">!</span>
          </div>
        ) : (
          <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center">
            <Check className="w-3 h-3 text-muted-foreground" strokeWidth={3} />
          </div>
        )}
      </div>

      {/* Labels */}
      <div className="min-w-0">
        <p className="text-sm font-medium leading-tight whitespace-nowrap">{title}</p>
        <p className="text-xs text-muted-foreground truncate max-w-[180px]">{subtitle}</p>
      </div>
    </button>,
    document.body
  );
}
