"use client";

import React from "react";
import Image from "next/image";
import type { Side } from "./types";
import { sideGradient } from "./sideTokens";

interface SideRingAvatarProps {
  side: Side;
  src: string;
  alt: string;
  /** Pixel size of the outer ring. Defaults to 180 (hero scale). */
  size?: number;
  /** Optional className applied to the outer wrapper. */
  className?: string;
  /** When true, adds a soft pulsing glow halo behind the ring. */
  glow?: boolean;
}

/**
 * Speaker avatar that mirrors the gold-ring construction (gradient outer →
 * inner dark spacer → image), recoloured by debate side.
 *   - side="A" → red corner gradient
 *   - side="B" → blue corner gradient
 */
export function SideRingAvatar({
  side,
  src,
  alt,
  size = 180,
  className = "",
  glow = true,
}: SideRingAvatarProps) {
  const gradient = sideGradient(side);
  const glowColor =
    side === "A" ? "rgba(225,29,72,0.45)" : "rgba(37,99,235,0.45)";

  return (
    <div
      className={`relative ${className}`}
      style={{ width: size, height: size }}
    >
      {glow && (
        <>
          <div
            className="absolute -inset-3 rounded-full opacity-50 blur-xl animate-pulse pointer-events-none"
            style={{ background: gradient }}
          />
          <div
            className="absolute -inset-2 rounded-full opacity-40 blur-lg pointer-events-none"
            style={{ background: gradient, animationDelay: "150ms" }}
          />
        </>
      )}
      <div
        className="absolute inset-0 rounded-full p-[3px]"
        style={{ background: gradient, boxShadow: `0 0 40px ${glowColor}` }}
      >
        <div className="w-full h-full rounded-full bg-white dark:bg-[#090909] p-[4px]">
          <Image
            src={src}
            alt={alt}
            width={size}
            height={size}
            className="w-full h-full object-cover rounded-full"
          />
        </div>
      </div>
    </div>
  );
}
