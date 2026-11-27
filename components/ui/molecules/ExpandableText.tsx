"use client";

import React, { useEffect, useRef, useState } from "react";

interface ExpandableTextProps {
  /** Plain text content. Use `children` for rich/HTML content instead. */
  text?: string;
  /** Rich content alternative to `text` — line-clamped while collapsed. */
  children?: React.ReactNode;
  /** Number of lines to show before truncating. Default 3. */
  maxLines?: number;
  /** Append a period if `text` doesn't end in `.`, `!`, `?`, `…`. Default true. Ignored when `children` is provided. */
  autoPeriod?: boolean;
  /** Wrapper class — applied to the relative-positioned outer div. */
  className?: string;
  /** Typography classes shared by paragraph + read-more/show-less buttons. */
  textClassName?: string;
  /** Optional class for the read-more/show-less buttons. Falls back to `textClassName`. */
  controlClassName?: string;
  /**
   * Solid background applied to the inline "read more" button. The mask-image
   * fade lets it blend over the truncated paragraph; `group-hover:` variants
   * keep it in sync with a `group`-marked ancestor whose own bg changes on hover.
   * Defaults match a white/`#0e0b16` card with the project's `hover:bg-gray-50 dark:hover:bg-dld-white/[0.05]` scheme.
   */
  fadeBgClassName?: string;
  /** Controlled expanded state. Falls back to internal state when omitted. */
  expanded?: boolean;
  /** Notified whenever the user toggles expansion. */
  onExpandedChange?: (expanded: boolean) => void;
}

const DEFAULT_FADE_BG =
  "bg-white dark:bg-[#0e0b16] group-hover:bg-gray-50 dark:group-hover:bg-[#151515] transition-colors";

const FADE_MASK = "linear-gradient(to right, transparent, black 10%)";

/**
 * Paragraph clamped to `maxLines` with an inline "read more" that fades in
 * from the truncation point and an inline "show less" appended when expanded.
 * Buttons inherit the paragraph's text style. Renders nothing if the trimmed
 * text is empty; renders a plain paragraph if it fits within `maxLines`.
 *
 * Accepts either `text` (plain) or `children` (rich/HTML) as the body source.
 * Expansion is internal by default; pass `expanded` + `onExpandedChange` to
 * control it from the parent (e.g. to gate sibling content like sources).
 */
export function ExpandableText({
  text,
  children,
  maxLines = 3,
  autoPeriod = true,
  className = "",
  textClassName = "",
  controlClassName,
  fadeBgClassName = DEFAULT_FADE_BG,
  expanded: controlledExpanded,
  onExpandedChange,
}: ExpandableTextProps) {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = controlledExpanded ?? internalExpanded;
  const setExpanded = (next: boolean) => {
    if (controlledExpanded === undefined) setInternalExpanded(next);
    onExpandedChange?.(next);
  };

  const [needsExpand, setNeedsExpand] = useState(false);
  const wrapperRef = useRef<HTMLElement>(null);

  const hasChildren = children !== undefined && children !== null && children !== false;
  const trimmed = (text ?? "").trim();
  const display =
    autoPeriod && trimmed && !".!?…".includes(trimmed.slice(-1))
      ? trimmed + "."
      : trimmed;

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || expanded) return;
    setNeedsExpand(el.scrollHeight > el.clientHeight + 1);
  }, [trimmed, expanded, maxLines, hasChildren, children]);

  if (!hasChildren && !trimmed) return null;

  const clampStyle: React.CSSProperties = expanded
    ? hasChildren
      ? {}
      : { whiteSpace: "pre-wrap" }
    : {
        display: "-webkit-box",
        WebkitBoxOrient: "vertical",
        WebkitLineClamp: maxLines,
        overflow: "hidden",
      };

  const buttonClass = controlClassName ?? textClassName;

  return (
    <div className={`relative ${className}`}>
      {hasChildren ? (
        <div
          ref={wrapperRef as React.RefObject<HTMLDivElement | null>}
          className={textClassName}
          style={clampStyle}
        >
          {children}
        </div>
      ) : (
        <p
          ref={wrapperRef as React.RefObject<HTMLParagraphElement | null>}
          className={textClassName}
          style={clampStyle}
        >
          {display}
          {expanded && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-expanded={expanded}
                className={`hover:underline ${buttonClass}`}
              >
                show less
              </button>
            </>
          )}
        </p>
      )}
      {hasChildren && expanded && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-expanded={expanded}
          className={`mt-2 hover:underline ${buttonClass}`}
        >
          show less
        </button>
      )}
      {!expanded && needsExpand && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={expanded}
          className={`absolute bottom-0 right-0 pl-6 hover:underline ${buttonClass} ${fadeBgClassName}`}
          style={{
            maskImage: FADE_MASK,
            WebkitMaskImage: FADE_MASK,
          }}
        >
          read more
        </button>
      )}
    </div>
  );
}

export default ExpandableText;
