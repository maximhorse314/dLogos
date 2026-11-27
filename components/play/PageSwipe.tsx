"use client";

import React, { useState } from "react";
import { SwipeMini } from "@/prototypes/swipe/components/SwipeMini";
import type { SwipeScope, SwipeSurface } from "@/prototypes/swipe/components/types";
import s from "./play.module.css";

interface PageSwipeProps {
  scope: SwipeScope;
  surface: Exclude<SwipeSurface, "swipe">;
  title: string;
  subtitle: string;
}

/**
 * A page's own Swipe, in the frame the page's Spin stands in: the page's nominations one at a time, right to vote,
 * left to skip. Nothing renders when the deck is empty.
 */
export function PageSwipe({ scope, surface, title, subtitle }: PageSwipeProps) {
  const [rooms, setRooms] = useState<number | null>(null);
  if (rooms === 0) return null;
  return (
    <section data-page-swipe={surface}>
      <div className={`${s.frame} ${s.wide}`}>
        <div>
          <p className={s.kicker}>Swipe</p>
          <h3 className={`${s.title} font-author`}>{title}</h3>
          {subtitle && <p className={s.sub}>{subtitle}</p>}
        </div>
        <div className={s.deck}>
          <SwipeMini scope={scope} surface={surface} tone="page" expandHref={null} onRooms={setRooms} />
        </div>
      </div>
    </section>
  );
}
