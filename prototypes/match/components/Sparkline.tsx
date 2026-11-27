"use client";

import React from "react";
import { sparklinePoints } from "./deckLogic";

interface SparklineProps {
  series: number[];
  width?: number;
  height?: number;
  className?: string;
}

/** Momentum trace on a card. Decorative — the number beside it carries the meaning. */
export function Sparkline({ series, width = 88, height = 28, className = "" }: SparklineProps) {
  const points = sparklinePoints(series, width, height);
  if (!points) return null;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
      focusable="false"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
