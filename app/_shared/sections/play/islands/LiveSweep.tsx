"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { isLive } from "@/lib/play/liveBand";

const noopSubscribe = () => () => {};
const onServer = () => false;

/**
 * The live band's one piece of client code: after mount it reads the viewer's clock, marks the band
 * (`data-live-band` = "live" | "latest", as the original's state does) and, when the newest row is under two days
 * old, draws the light that runs along the band's top edge. Before mount it is a hidden, empty span.
 */
export function LiveSweep({ newestAt, sweepClassName }: { newestAt: string; sweepClassName: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  // The viewer's clock, read on the client only: the server (and hydration) render it as not live.
  const live = useSyncExternalStore(noopSubscribe, () => isLive({ createdAt: newestAt }, Date.now()), onServer);
  useEffect(() => {
    const now = isLive({ createdAt: newestAt }, Date.now());
    const band = ref.current?.parentElement;
    if (band) band.dataset.liveBand = now ? "live" : "latest";
  }, [newestAt]);
  return <span ref={ref} hidden={!live} className={live ? sweepClassName : undefined} aria-hidden data-live-sweep={live || undefined} />;
}
