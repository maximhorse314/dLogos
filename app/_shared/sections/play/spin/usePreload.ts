"use client";

import { useEffect, useState } from "react";
import { warmImage } from "@/app/_shared/islands/warmImages";
import { reelImage } from "./Reels";

/** A slow CDN must not hold the machine hostage. */
const PRELOAD_DEADLINE_MS = 14000;

/**
 * Warm the reel images before the button goes live, so no cut ever shows a blank. The reels
 * only mount an <img> once its bytes are in (`loaded`), so this is the ONLY thing that ever asks
 * the network for a face. Through the page's one warming queue (`warmImage`: four at a time, in
 * order, never retried; a failed face draws as initials). Nothing starts until `enabled`.
 */
export function usePreload(urls: string[], readyAfter = Infinity, enabled = true) {
  const [loaded, setLoaded] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    for (const url of urls) {
      void warmImage(reelImage(url), controller.signal).then((ok) => {
        if (cancelled) return;
        if (ok) setLoaded((prev) => new Set(prev).add(url));
        else setFailed((prev) => new Set(prev).add(url));
      });
    }
    const deadline = setTimeout(() => !cancelled && setTimedOut(true), PRELOAD_DEADLINE_MS);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(deadline);
    };
  }, [urls, enabled]);

  // The queue runs in order, so the first `readyAfter` URLs are the first to settle: those are what gate SPIN,
  // and what the loading figure counts.
  const gate = urls.slice(0, Math.min(urls.length, readyAfter));
  const settledGate = gate.filter((u) => loaded.has(u) || failed.has(u)).length;
  return {
    ready: urls.length === 0 || timedOut || settledGate === gate.length,
    progress: gate.length ? settledGate / gate.length : 1,
    loaded,
    failed,
  };
}
