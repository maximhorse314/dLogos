"use client";

import React from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/utils/utils";
import { useFieldError } from "./FieldErrorContext";

export interface LabeledFieldProps {
  label: string;
  hint?: string;
  className?: string;
  /**
   * Validation key. When set, the field reads its error message from the row's
   * FieldErrorContext and, if present, turns the label destructive, outlines the
   * nested input/textarea/select, and renders the message below — keeping the
   * "destructive variant + message" treatment DRY (no per-field wiring). An
   * explicit `error` prop overrides the context lookup.
   */
  name?: string;
  error?: string;
  children: React.ReactNode;
}

/**
 * Wraps an input with a small uppercase label + optional hint. Used for
 * consistent typography across the seeding review components.
 */
export function LabeledField({ label, hint, className, name, error, children }: LabeledFieldProps) {
  const ctxError = useFieldError(name);
  const message = error ?? ctxError;
  const invalid = !!message;
  return (
    <div
      className={cn(
        "space-y-1.5",
        // Cascade the destructive outline to whatever input lives inside, so we
        // don't have to thread an `error` prop through every field component.
        invalid &&
          "[&_input]:border-destructive [&_textarea]:border-destructive [&_select]:border-destructive [&_[role=combobox]]:border-destructive",
        className,
      )}
    >
      <Label
        className={cn(
          "text-[11px] font-semibold uppercase tracking-wide",
          invalid ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {label}
        {hint && (
          <span className="ml-1.5 font-normal normal-case text-[10px] text-muted-foreground/60">
            {hint}
          </span>
        )}
      </Label>
      {children}
      {message && <p className="text-[11px] text-destructive">{message}</p>}
    </div>
  );
}
