"use client";

import React, { useEffect, useRef } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/utils/utils";

export interface AutoGrowTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
  /** Minimum height in px (default 72). */
  minHeight?: number;
  /** Cap on auto-grown height; beyond this the textarea scrolls internally. */
  maxHeight?: number;
}

/**
 * Native textarea that resizes itself to fit its content. When the content
 * exceeds `maxHeight`, the textarea scrolls internally with a shadcn-styled
 * scrollbar (slim, rounded, hsl(var(--border)) thumb).
 */
export const AutoGrowTextarea = React.forwardRef<HTMLTextAreaElement, AutoGrowTextareaProps>(
  ({ value, onChange, className, minHeight = 80, maxHeight = 100000, style, ...rest }, forwardedRef) => {
    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    const setRef = (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === "function") forwardedRef(node);
      else if (forwardedRef) (forwardedRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
    };

    useEffect(() => {
      const el = innerRef.current;
      if (!el) return;
      el.style.height = "auto";
      // Buffer past scrollHeight so the native scrollbar never flashes when
      // content exactly fills the box. Border-box rounding + sub-pixel
      // line-height can leave a 1–2px deficit; a generous 12px buffer
      // keeps `clientHeight >= scrollHeight` across all the font sizes /
      // leading the modal uses.
      const next = Math.min(Math.max(el.scrollHeight + 12, minHeight), maxHeight);
      el.style.height = `${next}px`;
    }, [value, minHeight, maxHeight]);

    return (
      <Textarea
        ref={setRef}
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
        rows={1}
        className={cn(
          "resize-none leading-relaxed",
          // Default-grown textareas never overflow their cap — but when a
          // caller explicitly sets a low maxHeight (e.g. transcript: 360),
          // the native scrollbar takes over with shadcn styling.
          "[scrollbar-width:thin] [scrollbar-color:hsl(var(--border))_transparent]",
          "[&::-webkit-scrollbar]:w-2.5",
          "[&::-webkit-scrollbar-track]:bg-transparent",
          "[&::-webkit-scrollbar-thumb]:bg-border",
          "[&::-webkit-scrollbar-thumb]:rounded-full",
          "[&::-webkit-scrollbar-thumb:hover]:bg-muted-foreground/40",
          className,
        )}
        style={{ minHeight: `${minHeight}px`, maxHeight: `${maxHeight}px`, ...style }}
        {...rest}
      />
    );
  },
);
AutoGrowTextarea.displayName = "AutoGrowTextarea";
