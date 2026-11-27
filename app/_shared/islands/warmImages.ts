"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * IMAGE WARMING for the play sections (Spin's reels, Swipe's shuffle): pictures fetched before
 * they are drawn, so an animation frame never waits for one. Every request goes through
 * `/_next/image`, which a firewall rule limits to 200 per 10 s per visitor, so warming is held to
 * what the first move needs, waits until its section has held the screen for a moment and the
 * browser is idle (`useSettledAndIdle`: a visitor scrolling past warms nothing; the footer's
 * constellation uses the same gate for its pictures), and runs at most `MAX_IN_FLIGHT` at a time
 * across the page. A failed image is never retried (a 429 retried is another 429); the caller
 * shows its fallback.
 */

const MAX_IN_FLIGHT = 4;

interface Job {
  src: string;
  resolve: (ok: boolean) => void;
}

const answers = new Map<string, Promise<boolean>>();
const queue: Job[] = [];
let inFlight = 0;

function pump() {
  while (inFlight < MAX_IN_FLIGHT && queue.length > 0) {
    const job = queue.shift() as Job;
    inFlight += 1;
    const img = new window.Image();
    const settle = (ok: boolean) => {
      inFlight -= 1;
      job.resolve(ok);
      pump();
    };
    img.onload = () => settle(true);
    img.onerror = () => settle(false);
    img.src = job.src;
  }
}

/**
 * Fetches `src` once per page: true when its bytes are in, false when it failed. Never retried.
 * `signal` drops it from the queue if it has not started yet (it answers false, and a later ask
 * queues it again); a started request runs to its end.
 */
export function warmImage(src: string, signal?: AbortSignal): Promise<boolean> {
  const known = answers.get(src);
  if (known) return known;
  const answer = new Promise<boolean>((resolve) => {
    const job: Job = { src, resolve };
    queue.push(job);
    signal?.addEventListener(
      "abort",
      () => {
        const at = queue.indexOf(job);
        if (at < 0) return;
        queue.splice(at, 1);
        answers.delete(src);
        resolve(false);
      },
      { once: true },
    );
  });
  answers.set(src, answer);
  pump();
  return answer;
}

/** True once `ref`'s element is within `rootMargin` of the viewport (then stays true). */
export function useNearViewport(ref: RefObject<Element | null>, rootMargin = "600px 0px"): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setNear(true), 0);
      return () => window.clearTimeout(timer);
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, ref, rootMargin]);
  return near;
}

/**
 * How long a play section must hold the screen before its warm-up starts. A visitor scrolling
 * past never plays it, and its faces would only spend the page's image budget.
 */
const DWELL_MS = 1000;

/** On screen: half the section, or half the viewport when the section is taller than that. */
function holdsScreen(entry: IntersectionObserverEntry): boolean {
  if (!entry.isIntersecting) return false;
  const viewport = entry.rootBounds?.height ?? window.innerHeight;
  return entry.intersectionRect.height >= Math.min(entry.boundingClientRect.height, viewport) / 2;
}

/**
 * True once the section has held the screen for `DWELL_MS` (then stays true) and the browser has
 * had an idle moment since: when a play section's warm-up may start.
 */
export function useSettledAndIdle(ref: RefObject<Element | null>, dwellMs = DWELL_MS): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (settled || !el) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setSettled(true), 0);
      return () => window.clearTimeout(timer);
    }
    let timer: number | undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry && holdsScreen(entry)) timer ??= window.setTimeout(() => setSettled(true), dwellMs);
        else if (timer !== undefined) {
          window.clearTimeout(timer);
          timer = undefined;
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [settled, ref, dwellMs]);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!settled || idle) return undefined;
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(() => setIdle(true), { timeout: 2000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(() => setIdle(true), 200);
    return () => window.clearTimeout(timer);
  }, [settled, idle]);
  return idle;
}
