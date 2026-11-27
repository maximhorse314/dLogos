"use client";

import { useEffect, useState } from "react";
import { reelImage } from "./Reels";

/**
 * How many images load at once, per lane. Wikimedia answers a burst with 429s
 * and most headshots live there, so it gets a narrow lane of its own; show
 * artwork sits on podcast CDNs that are happy to be asked all at once.
 */
const SLOW_LANE = /upload\.wikimedia\.org/;
const LANE_CONCURRENCY = { slow: 3, fast: 10 };
const PRELOAD_RETRY_MS = 1400;
/** A slow CDN must not hold the machine hostage. */
const PRELOAD_DEADLINE_MS = 14000;

/**
 * Warm every reel image before the button goes live, so no cut ever shows a
 * blank. A small queue with one retry, not fifty requests at once: the reels
 * only mount an <img> once its bytes are in (`loaded`), so the queue is the
 * ONLY thing that ever asks the network for a face.
 */
export function usePreload(urls: string[], readyAfter = Infinity) {
  const [loaded, setLoaded] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const runLane = (laneUrls: string[], concurrency: number) => {
      const queue = laneUrls.map((url) => ({ url, tries: 0 }));
      let active = 0;
      const pump = () => {
        while (!cancelled && active < concurrency && queue.length > 0) {
          const job = queue.shift();
          if (!job) return;
          active += 1;
          const img = new window.Image();
          img.onload = () => {
            active -= 1;
            if (!cancelled) setLoaded((prev) => new Set(prev).add(job.url));
            pump();
          };
          img.onerror = () => {
            active -= 1;
            if (job.tries < 1) {
              timers.push(
                setTimeout(() => {
                  queue.push({ url: job.url, tries: job.tries + 1 });
                  pump();
                }, PRELOAD_RETRY_MS)
              );
            } else if (!cancelled) {
              setFailed((prev) => new Set(prev).add(job.url));
            }
            pump();
          };
          // The retry gets its own URL so a cached 429 cannot answer it.
          const src = reelImage(job.url);
          img.src = job.tries === 0 ? src : `${src}${src.includes("?") ? "&" : "?"}r=${job.tries}`;
        }
      };
      pump();
    };
    runLane(urls.filter((u) => SLOW_LANE.test(u)), LANE_CONCURRENCY.slow);
    runLane(urls.filter((u) => !SLOW_LANE.test(u)), LANE_CONCURRENCY.fast);
    timers.push(setTimeout(() => !cancelled && setTimedOut(true), PRELOAD_DEADLINE_MS));
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [urls]);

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

