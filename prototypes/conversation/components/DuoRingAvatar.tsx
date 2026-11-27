"use client";

import React from "react";
import Image from "next/image";
import type { Duo } from "./types";
import { duoGradient, duoGlowColor } from "./duoTokens";

interface DuoRingAvatarProps {
  duo: Duo;
  src: string;
  alt: string;
  /** Intrinsic pixel size for next/image. Defaults to 180 (hero scale). */
  size?: number;
  /**
   * Tailwind size classes for the wrapper (e.g. "h-28 w-28 sm:h-40 sm:w-40").
   * When provided, they replace the fixed inline width/height so the ring can
   * scale responsively.
   */
  sizeClassName?: string;
  className?: string;
  /** When true, adds the soft pulsing glow halo behind the ring. */
  glow?: boolean;
}

/**
 * Speaker avatar mirroring the nomination hero's gold-ring construction
 * (gradient outer → light/dark spacer → image), toned per speaker:
 *   - duo="A" → dLogos gold gradient
 *   - duo="B" → podcast purple gradient
 */
export function DuoRingAvatar({
  duo,
  src,
  alt,
  size = 180,
  sizeClassName,
  className = "",
  glow = true,
}: DuoRingAvatarProps) {
  const gradient = duoGradient(duo);

  return (
    <div
      className={`relative ${sizeClassName ?? ""} ${className}`}
      style={sizeClassName ? undefined : { width: size, height: size }}
    >
      {glow && (
        <>
          <div
            className="pointer-events-none absolute -inset-3 rounded-full opacity-40 blur-xl animate-pulse"
            style={{ background: gradient }}
          />
          <div
            className="pointer-events-none absolute -inset-2 rounded-full opacity-30 blur-lg"
            style={{ background: gradient }}
          />
        </>
      )}
      <div
        className="absolute inset-0 rounded-full p-[3px]"
        style={{ background: gradient, boxShadow: `0 0 40px ${duoGlowColor(duo)}` }}
      >
        <div className="h-full w-full rounded-full bg-white p-[4px] dark:bg-[#090909]">
          <Image
            src={src}
            alt={alt}
            width={size}
            height={size}
            className="h-full w-full rounded-full object-cover"
          />
        </div>
      </div>
    </div>
  );
}
