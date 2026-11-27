"use client";

import React from "react";
import Image from "next/image";
import { imageUrlOr } from "@/lib/images/renderable";
import type { NominationSponsor } from "@/services/nominations";

interface NominationSponsorChipProps {
  sponsor: NominationSponsor;
  /** "sm" sits in the Presented-by strip; "md"/"lg" in the tiered cards. */
  size?: "sm" | "md" | "lg";
  /** When true, wraps in an <a> link to the sponsor site. */
  asLink?: boolean;
  className?: string;
}

/* The chip heights above, in pixels, because next/image needs a number and a
   Tailwind class is not one. Kept beside CHIP_HEIGHT so the two cannot drift. */
const LOGO_PX: Record<NonNullable<NominationSponsorChipProps["size"]>, number> = {
  sm: 28,
  md: 40,
  lg: 56,
};

const CHIP_HEIGHT: Record<NonNullable<NominationSponsorChipProps["size"]>, string> = {
  sm: "h-7",
  md: "h-10",
  lg: "h-14",
};

const LOGO_PAD: Record<NonNullable<NominationSponsorChipProps["size"]>, string> = {
  sm: "px-2 py-1",
  md: "px-3 py-1.5",
  lg: "px-4 py-2",
};

const WORDMARK_TEXT: Record<NonNullable<NominationSponsorChipProps["size"]>, string> = {
  sm: "text-[11px] tracking-[0.16em]",
  md: "text-sm tracking-[0.14em]",
  lg: "text-lg tracking-[0.12em]",
};

const NAME_LABEL: Record<NonNullable<NominationSponsorChipProps["size"]>, string> = {
  sm: "text-[9px] tracking-[0.12em]",
  md: "text-[10px] tracking-[0.12em]",
  lg: "text-xs tracking-[0.12em]",
};

/** Local /public assets render directly; external (admin-uploaded) logos are proxied. */
function resolveLogoSrc(url: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("/")) return url;
  return imageUrlOr(url);
}

/**
 * Sponsor chip. When a logo is set, renders the brand logo on a white chip (so
 * the logo always has the contrast it needs) with a small uppercase name label.
 * When no logo, falls back to a colored wordmark using the brand colors stored
 * in `metadata.bg_color` / `metadata.fg_color` (defaulting to the accent color).
 *
 * The same chip is used in the Presented-by strip and the tiered sponsor cards
 * so brand recognition stays consistent across the page.
 */
export function NominationSponsorChip({
  sponsor,
  size = "md",
  asLink = true,
  className = "",
}: NominationSponsorChipProps) {
  const logoSrc = resolveLogoSrc(sponsor.logo_url);
  const meta = sponsor.metadata ?? {};
  const bgColor = (meta["bg_color"] as string | undefined) ?? sponsor.accent_color ?? "#0A0A0A";
  const fgColor = (meta["fg_color"] as string | undefined) ?? "#FFFFFF";
  const border = sponsor.accent_color
    ? `1px solid ${sponsor.accent_color}`
    : "1px solid rgba(0,0,0,0.08)";

  const inner = logoSrc ? (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white ${CHIP_HEIGHT[size]} ${LOGO_PAD[size]} ${className}`}
      style={{ border }}
    >
      <Image
        src={logoSrc}
        alt={`${sponsor.name} logo`}
        width={LOGO_PX[size]}
        height={LOGO_PX[size]}
        loading="lazy"
        className="aspect-square h-full w-auto object-contain"
      />
      <span className={`hidden font-extrabold uppercase text-neutral-800 sm:inline ${NAME_LABEL[size]}`}>
        {sponsor.name}
      </span>
    </span>
  ) : (
    <span
      className={`inline-flex items-center justify-center rounded-md font-black uppercase ${CHIP_HEIGHT[size]} ${LOGO_PAD[size]} ${WORDMARK_TEXT[size]} ${className}`}
      style={{ background: bgColor, color: fgColor, border }}
    >
      {sponsor.name}
    </span>
  );

  if (!asLink || !sponsor.link) return inner;
  return (
    <a
      href={sponsor.link}
      target="_blank"
      rel="sponsored noopener noreferrer"
      className="inline-flex shrink-0 transition-transform hover:-translate-y-[1px]"
      title={sponsor.tagline ?? sponsor.name}
    >
      {inner}
    </a>
  );
}
