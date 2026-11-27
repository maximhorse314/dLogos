"use client";

import React from "react";
import type { SponsorBrand } from "./types";

interface SponsorWordmarkProps {
  sponsor: SponsorBrand;
  /** "sm" sits in the slim bars; "md" in the sponsor-grid cards; "lg" on the share card. */
  size?: "sm" | "md" | "lg";
  /** When true, wraps in an <a> link to the sponsor site. */
  asLink?: boolean;
  /** Force the wordmark-only style even when a logoUrl is present. */
  forceWordmark?: boolean;
  className?: string;
}

const CHIP_HEIGHT: Record<NonNullable<SponsorWordmarkProps["size"]>, string> = {
  sm: "h-7",
  md: "h-10",
  lg: "h-16",
};

const TEXT_SIZE: Record<NonNullable<SponsorWordmarkProps["size"]>, string> = {
  sm: "text-[11px] tracking-[0.16em]",
  md: "text-sm tracking-[0.14em]",
  lg: "text-2xl tracking-[0.12em]",
};

const LOGO_PAD: Record<NonNullable<SponsorWordmarkProps["size"]>, string> = {
  sm: "px-2 py-1",
  md: "px-3 py-1.5",
  lg: "px-4 py-2",
};

const NAME_LABEL: Record<NonNullable<SponsorWordmarkProps["size"]>, string> = {
  sm: "text-[9px] tracking-[0.12em]",
  md: "text-[10px] tracking-[0.12em]",
  lg: "text-xs tracking-[0.12em]",
};

/**
 * Sponsor chip — when `logoUrl` is set the chip renders the brand's logo
 * image on a white background (so the logo always has the contrast it
 * needs), with a small uppercase name label beneath. When no `logoUrl`,
 * falls back to a colored wordmark rectangle.
 *
 * The same chip shape is used everywhere sponsors appear: top/bottom bars,
 * sponsor grid, and the etched share-card strip, so brand recognition is
 * consistent across the prototype.
 */
export function SponsorWordmark({
  sponsor,
  size = "md",
  asLink = true,
  forceWordmark = false,
  className = "",
}: SponsorWordmarkProps) {
  const hasLogo = !!sponsor.logoUrl && !forceWordmark;

  const inner = hasLogo ? (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white ${CHIP_HEIGHT[size]} ${LOGO_PAD[size]} ${className}`}
      style={{ border: sponsor.accentColor ? `1px solid ${sponsor.accentColor}` : "1px solid rgba(0,0,0,0.08)" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={sponsor.logoUrl}
        alt={`${sponsor.name} logo`}
        loading="lazy"
        className="aspect-square h-full w-auto object-contain"
      />
      <span className={`hidden font-extrabold uppercase text-neutral-800 sm:inline ${NAME_LABEL[size]}`}>
        {sponsor.name}
      </span>
    </span>
  ) : (
    <span
      className={`inline-flex items-center justify-center rounded-md font-black uppercase ${CHIP_HEIGHT[size]} ${LOGO_PAD[size]} ${TEXT_SIZE[size]} ${className}`}
      style={{
        background: sponsor.bgColor,
        color: sponsor.fgColor,
        border: sponsor.accentColor ? `1px solid ${sponsor.accentColor}` : "none",
      }}
    >
      {sponsor.name}
    </span>
  );

  if (!asLink) return inner;
  return (
    <a
      href={sponsor.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 transition-transform hover:-translate-y-[1px]"
      title={sponsor.tagline}
    >
      {inner}
    </a>
  );
}
