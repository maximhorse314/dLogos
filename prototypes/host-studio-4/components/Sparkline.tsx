"use client";

import React from "react";

interface SparklineProps {
  points: number[];
  className?: string;
}

const VIEW_W = 100;
const VIEW_H = 28;
const PAD = 2;

/**
 * Weekly vote trend as a bare polyline. Stroke is `currentColor`, so callers
 * set the hue with a text class (`text-dld-violet`, `text-emerald-500`) and
 * the line inherits whatever the surrounding theme resolved.
 */
export function Sparkline({ points, className = "" }: SparklineProps) {
  if (points.length < 2) return null;

  // Normalize against the series' own max so a flat-but-high line and a
  // flat-but-low line both read as flat rather than as different heights.
  const max = Math.max(...points, 1);
  const stepX = (VIEW_W - PAD * 2) / (points.length - 1);
  const path = points
    .map((p, i) => {
      const x = PAD + i * stepX;
      const y = VIEW_H - PAD - (p / max) * (VIEW_H - PAD * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <polyline
        points={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
