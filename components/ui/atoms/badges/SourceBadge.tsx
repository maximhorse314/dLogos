"use client";

import React from "react";

export type VoteSource = "app" | "x";

export interface SourceBadgeProps {
  source: VoteSource;
  /** Original post URL (e.g. tweet URL) stored on the vote. */
  contentUrl?: string | null;
  /** Voter X handle, used to build fallback link when contentUrl is null. */
  handle?: string | null;
  /**
   * Badge size:
   * - "xs": corner overlay on a hexagon avatar
   * - "sm": inline badge next to a name/row (slightly larger, hoverable)
   */
  size?: "xs" | "sm";
  className?: string;
  /** Stop click propagation on the link — use when nested inside a clickable row. */
  stopPropagation?: boolean;
  /**
   * Custom aria-label. Defaults to a sensible description of the source.
   */
  ariaLabel?: string;
}

const X_PATH =
  "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d={X_PATH} />
    </svg>
  );
}

/**
 * Strip a leading "@" from a handle. Returns null for empty/undefined handles.
 */
function stripAt(handle?: string | null): string | null {
  if (!handle) return null;
  const cleaned = handle.trim().replace(/^@/, "");
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Small badge showing where a vote originated:
 * - X (Twitter): links to the stored post URL, or falls back to the voter's X profile.
 * - dLogos: decorative only — non-clickable.
 */
export function SourceBadge({
  source,
  contentUrl,
  handle,
  size = "xs",
  className = "",
  stopPropagation = false,
  ariaLabel,
}: SourceBadgeProps) {
  if (source === "x") {
    const cleanHandle = stripAt(handle);
    const href =
      contentUrl && contentUrl.trim().length > 0
        ? contentUrl
        : cleanHandle
          ? `https://x.com/${cleanHandle}`
          : null;

    const label =
      ariaLabel ??
      (contentUrl ? "View original post on X" : cleanHandle ? `View @${cleanHandle} on X` : "Voted on X");

    const iconClass = size === "xs" ? "w-3 h-3" : "w-4 h-4";
    const boxClass =
      size === "xs"
        ? "inline-flex items-center justify-center w-4 h-4 rounded-[3px] bg-black text-white shadow-[0_0_0_1.5px_rgba(255,255,255,0.85)] dark:shadow-[0_0_0_1.5px_rgba(9,9,9,0.85)]"
        : "inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-black text-white hover:bg-black/80 transition-colors";

    if (!href) {
      return (
        <span className={`${boxClass} ${className}`} aria-label={label}>
          <XIcon className={iconClass} />
        </span>
      );
    }

    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
        }}
        className={`${boxClass} ${className}`}
        aria-label={label}
        title={label}
      >
        <XIcon className={iconClass} />
      </a>
    );
  }

  // source === "app" → decorative dLogos badge
  const label = ariaLabel ?? "Voted on dLogos";
  const imgClass = size === "xs" ? "w-3 h-3" : "w-4 h-4";
  const boxClass =
    size === "xs"
      ? "inline-flex items-center justify-center w-4 h-4 rounded-[3px] bg-white dark:bg-dld-white/95 shadow-[0_0_0_1.5px_rgba(255,255,255,0.85)] dark:shadow-[0_0_0_1.5px_rgba(9,9,9,0.85)] p-[1.5px]"
      : "inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-white dark:bg-dld-white/95 p-[2px]";

  return (
    <span className={`${boxClass} ${className}`} aria-label={label} title={label}>
      {/*
        A raw <img> DELIBERATELY. This is a static, same-origin SVG: next/image
        refuses to optimize SVG unless images.dangerouslyAllowSVG is turned on,
        and turning that on to serve our own 20px logo is a security trade for
        nothing. Vector has no resolution to reduce.
      */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/dLogos_logo.svg" alt="" aria-hidden="true" className={`${imgClass} object-contain`} />
    </span>
  );
}

export default SourceBadge;
