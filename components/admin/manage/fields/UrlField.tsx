"use client";

import React from "react";
import { ExternalLink } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/utils/utils";
import { useFieldError } from "./FieldErrorContext";

export interface UrlFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Optional sub-label text shown next to the field name. */
  hint?: string;
  /** Validation key (reads the row's FieldErrorContext); `error` overrides it. */
  name?: string;
  error?: string;
}

function isLikelyUrl(s: string): boolean {
  if (!s) return false;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    return !!u.hostname && u.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * URL input with a trailing button that opens the URL in a new tab. The
 * button is disabled until the value parses as a usable URL.
 */
export function UrlField(props: UrlFieldProps) {
  const ctxError = useFieldError(props.name);
  const message = props.error ?? ctxError;
  const invalid = !!message;
  const open = () => {
    if (!isLikelyUrl(props.value)) return;
    const href = props.value.startsWith("http") ? props.value : `https://${props.value}`;
    window.open(href, "_blank", "noopener,noreferrer");
  };
  return (
    <div className="space-y-1.5">
      {props.label && (
        <Label
          className={cn(
            "text-[11px] font-semibold uppercase tracking-wide",
            invalid ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {props.label}
          {props.hint && (
            <span className="ml-1.5 font-normal normal-case text-[10px] text-muted-foreground/60">
              {props.hint}
            </span>
          )}
        </Label>
      )}
      <div className="relative flex items-center">
        <Input
          value={props.value}
          onChange={(ev) => props.onChange(ev.target.value)}
          disabled={props.disabled}
          placeholder={props.placeholder ?? "https://…"}
          className={cn("h-8 pr-9 text-xs font-mono", invalid && "border-destructive")}
        />
        <button
          type="button"
          onClick={open}
          disabled={props.disabled || !isLikelyUrl(props.value)}
          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
          aria-label="Open URL in new tab"
          title="Open in new tab"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
      {message && <p className="text-[11px] text-destructive">{message}</p>}
    </div>
  );
}
