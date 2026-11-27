"use client";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { SkyPool } from "../footerLogic";
import type { RidersProps } from "./Riders";
import { useSettledAndIdle } from "../../../islands/warmImages";
import s from "../siteFooter.module.css";

const loadRiders = () => import("./Riders").then((m) => m.Riders);

/**
 * The constellation's box. The halo, rings and wordmark are server children
 * and paint at once; the orbiting marks (`Riders`: the animation loop and the
 * picture swaps) are a separate chunk, fetched once the constellation has held
 * the screen for a moment (`useSettledAndIdle`): its 14 pictures are
 * `/_next/image` requests, which a visitor scrolling past should not spend.
 * Decorative for assistive tech: every destination is also reachable from the
 * footer's own links.
 */
export function LazySky({ pool, children }: { pool: SkyPool; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [Riders, setRiders] = useState<ComponentType<RidersProps> | null>(null);
  const empty = !pool.faces.length && !pool.shows.length;

  const settled = useSettledAndIdle(box);

  useEffect(() => {
    if (empty || !settled) return undefined;
    let live = true;
    void loadRiders().then((C) => {
      if (live) setRiders(() => C);
    });
    return () => {
      live = false;
    };
  }, [empty, settled]);

  return (
    <div ref={box} className={s.sky} aria-hidden="true">
      {children}
      {Riders ? <Riders boxRef={box} pool={pool} /> : null}
    </div>
  );
}
