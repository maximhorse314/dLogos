import * as React from "react";

import { cn } from "utils/utils";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hideScrollbar?: boolean;
  autoResize?: boolean;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, hideScrollbar = false, autoResize = false, onChange, onFocus, ...props }, ref) => {
    const internalRef = React.useRef<HTMLTextAreaElement | null>(null);
    const mergedRef = React.useCallback(
      (el: HTMLTextAreaElement | null) => {
        (internalRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
      },
      [ref]
    );

    const resize = React.useCallback(() => {
      const el = internalRef.current;
      if (!el || !autoResize) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }, [autoResize]);

    React.useEffect(() => {
      if (autoResize) {
        const id = requestAnimationFrame(() => resize());
        return () => cancelAnimationFrame(id);
      }
    }, [autoResize, props.value, resize]);

    return (
      <textarea
        className={cn(
          "flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          !autoResize && "min-h-[60px]",
          hideScrollbar && "no-scrollbar",
          autoResize && "resize-none overflow-hidden min-h-[2.25rem]",
          className
        )}
        ref={mergedRef}
        onChange={(e) => {
          onChange?.(e);
        }}
        onFocus={(e) => {
          if (autoResize) resize();
          onFocus?.(e);
        }}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
