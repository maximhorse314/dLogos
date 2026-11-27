"use client";

import React from "react";
import Image from "next/image";

const GOLD_GRADIENT = "linear-gradient(135deg, #947845, #FFCC5F, #E0C995)";

interface RingAvatarProps {
  src: string;
  alt: string;
  /** Intrinsic pixel size for next/image. */
  size?: number;
  /** Tailwind size classes for the wrapper (responsive sizing). */
  sizeClassName?: string;
  className?: string;
  glow?: boolean;
}

/**
 * Canonical gold-ring speaker avatar (gradient outer → light/dark spacer →
 * image). Both guests of honor wear gold here: an in-person gathering has no
 * corners, only guests.
 */
export function RingAvatar({
  src,
  alt,
  size = 160,
  sizeClassName,
  className = "",
  glow = true,
}: RingAvatarProps) {
  return (
    <div
      className={`relative ${sizeClassName ?? ""} ${className}`}
      style={sizeClassName ? undefined : { width: size, height: size }}
    >
      {glow && (
        <div
          className="pointer-events-none absolute -inset-3 rounded-full opacity-40 blur-xl animate-pulse"
          style={{ background: GOLD_GRADIENT }}
        />
      )}
      <div
        className="absolute inset-0 rounded-full p-[3px]"
        style={{ background: GOLD_GRADIENT, boxShadow: "0 0 40px rgba(255,204,95,0.35)" }}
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
