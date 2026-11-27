"use client";

import React from "react";

interface BlinkerArrowProps {
  /** Visual scale — controls the chevron size. */
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_PX: Record<NonNullable<BlinkerArrowProps["size"]>, number> = {
  sm: 18,
  md: 32,
  lg: 56,
};

/**
 * Right-pointing chevron stack that pulses on a staggered timer — reads as
 * "this guest is on their way to that podcast". Three chevrons fade in and
 * out in sequence (200 ms offsets) so it animates like a turn-signal indicator.
 *
 * Self-injects the keyframes once per page so we don't need to touch
 * tailwind.config or globals.css for a single prototype.
 */
export function BlinkerArrow({ size = "md", className = "" }: BlinkerArrowProps) {
  // Inject keyframes on mount — idempotent guard via known style id.
  React.useEffect(() => {
    const STYLE_ID = "blinker-arrow-keyframes";
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      @keyframes blinker-arrow-pulse {
        0%, 100% { opacity: 0.15; transform: translateX(-2px); }
        50%      { opacity: 1;    transform: translateX(2px); }
      }
    `;
    document.head.appendChild(style);
  }, []);

  const px = SIZE_PX[size];
  const stroke = size === "lg" ? 5 : size === "md" ? 4 : 3;
  const chevron = (delay: number, key: string) => (
    <svg
      key={key}
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      style={{
        animation: "blinker-arrow-pulse 1.1s ease-in-out infinite",
        animationDelay: `${delay}ms`,
      }}
    >
      <path
        d="M9 6 L15 12 L9 18"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  return (
    <div
      aria-hidden
      role="img"
      className={`inline-flex items-center text-amber-500 dark:text-amber-400 ${className}`}
      // Slight negative gap so the chevrons overlap and read as one solid arrow head.
      style={{ gap: -Math.round(px * 0.35) }}
    >
      {chevron(0, "c1")}
      {chevron(180, "c2")}
      {chevron(360, "c3")}
    </div>
  );
}
