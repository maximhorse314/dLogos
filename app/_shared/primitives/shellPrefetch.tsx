"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ShellWarm } from "../lib/rootShellPrefetch";

/** A queued prefetch: its place in `ROOT_SHELL_PREFETCH`, its path (a saved page's arrives later), and the call. */
type Prefetch = { order: number; href: PromiseLike<string | null>; run: (href: string) => void };

/** The pause between two prefetches, so each one's response is handled before the next starts. */
const GAP_MS = 1000;

/**
 * One queue for the page: the routes are prefetched one at a time, never together, in their
 * `ROOT_SHELL_PREFETCH` order. Every entry joins it when the root hydrates, a saved page's with its
 * path still on the way, so the list's order holds on every page.
 */
const queue: Prefetch[] = [];
let pumping = false;

function enqueue(prefetch: Prefetch) {
  const at = queue.findIndex((p) => p.order > prefetch.order);
  queue.splice(at === -1 ? queue.length : at, 0, prefetch);
}

/**
 * Starts the queue at hydration, a beat apart from the second prefetch on. No wait for `load` or an
 * idle period: on a phone that put the nomination's shell seconds after `load`, and a tap before it
 * landed showed only the progress bar (engineer's decision, 2026-10-22; caching.md §7). The start
 * waits one microtask, so every entry of the root's commit is queued before the head is picked.
 */
function pump() {
  if (pumping) return;
  pumping = true;
  const next = () => {
    const prefetch = queue.shift();
    if (!prefetch) {
      pumping = false;
      return;
    }
    // A saved page's path streams in the page's HTML; a route with no saved page is skipped at once.
    void prefetch.href.then((href) => {
      if (href) prefetch.run(href);
      window.setTimeout(next, href ? GAP_MS : 0);
    });
  };
  queueMicrotask(next);
}

/**
 * Prefetches `href` once per visit (the root layout mounts it once; the router dedups the rest),
 * from hydration, one route at a time in `order` (the entry's place in `ROOT_SHELL_PREFETCH`).
 * Rendered only by `RootShellPrefetch`, for the `ROOT_SHELL_PREFETCH` entries: a detail route's
 * saved page or a bare static or flow path. Each prefetch is a CDN hit, and it gives the router the
 * route's App Shell, which every other URL of the route reuses (docs/playbooks/caching.md §7). A
 * saved page's `href` is the server's promise of its path (`null`: no saved page), so the entry
 * takes its place in the queue at once instead of after a Suspense boundary hydrates (on a long
 * page, after the later entries). `warm`: the JS the step cannot commit without, loaded with its
 * shell (`ShellWarm`).
 */
export function ShellPrefetch({ href, order, warm }: { href: string | PromiseLike<string | null>; order: number; warm?: ShellWarm }) {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    enqueue({
      order,
      href: typeof href === "string" ? Promise.resolve(href) : href,
      run: (path) => {
        if (cancelled) return;
        router.prefetch(path);
        if (warm === "picker") void import("@/app/(standalone)/nominate/_components/islands/lazy").then((m) => m.warmPickerStage());
      },
    });
    pump();
    return () => {
      cancelled = true;
    };
  }, [href, order, warm, router]);
  return null;
}
