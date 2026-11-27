"use client";

import React from "react";
import { CardBody, CompactBody } from "./SwipeCard";
import s from "./swipe.module.css";
import type { SwipeRoom } from "@/lib/swipe/types";

/** Frames shorter than this read as motion, so the picture blurs a little; the slow ones near the landing are sharp. */
const FAST_MS = 120;

/**
 * The top card while a shuffle spins: the same card body, one nomination per frame, blurred while the frames are
 * fast and sharpening as they slow, with a small pop when it lands. It takes no drag and reads no crowd.
 */
export function ShuffleCard({ frame, frameMs, landed, variant = "full" }: { frame: SwipeRoom; frameMs: number; landed: boolean; variant?: "full" | "compact" }) {
  const fast = !landed && frameMs < FAST_MS;
  const compact = variant === "compact";
  return (
    <article
      className={`${compact ? s.miniCard : s.card} ${s.spinning} ${fast ? s.spinFast : ""} ${landed ? s.spinLanded : ""}`}
      aria-live="off"
      aria-label="Shuffling"
      data-swipe-shuffling={landed ? "landed" : "spinning"}
      data-swipe-frame={frame.id}
    >
      {compact ? <CompactBody room={frame} vote={undefined} live={false} /> : <CardBody room={frame} vote={undefined} live={false} />}
    </article>
  );
}
