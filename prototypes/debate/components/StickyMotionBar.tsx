"use client";

import React from "react";

interface StickyMotionBarProps {
  motion: string;
}

export function StickyMotionBar({ motion }: StickyMotionBarProps) {
  return (
    <div className="sticky top-[44px] z-20 w-full border-b border-neutral-900 bg-neutral-950/90 backdrop-blur">
      <div className="mx-auto max-w-6xl px-6 py-2.5">
        <p className="font-author text-sm italic text-neutral-400">
          <span className="mr-2 text-neutral-600">Motion ·</span>
          {motion}
        </p>
      </div>
    </div>
  );
}
