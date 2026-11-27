"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import ex from "@/app/_shared/styles/explore.module.css";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { lastScreenBefore } from "@/lib/navigation/lastScreen";
import { captureEvent } from "@/utils/analytics";
import { isUserSignedIn } from "@/utils/userStorage";
import { SheetPortal } from "@/app/_shared/sections/play/swipe/Sheet";
import { SwipeCompact } from "@/app/_shared/sections/play/swipe/SwipeCompact";
import { SwipeFull } from "@/app/_shared/sections/play/swipe/SwipeFull";
import { SwipeOverlays } from "@/app/_shared/sections/play/swipe/SwipeOverlays";
import { isDefaultFilter, withImages } from "@/lib/swipe/swipeLogic";
import { useSwipeController } from "@/app/_shared/sections/play/swipe/useSwipeController";
import s from "@/app/_shared/sections/play/swipe/swipe.module.css";
import type { SwipeDeckData } from "@/lib/swipe/types";

type Size = "compact" | "full";

const noopSubscribe = () => () => {};
const sizeInUrl = (): Size => (new URLSearchParams(window.location.search).get("v") === "2" ? "full" : "compact");
const onServer = () => null;

/**
 * /swipe: one real nomination at a time. Compact by default (the size other
 * pages embed); `?v=2` is the full-screen deck. Both sizes run on one
 * controller, so switching keeps the fan's place, votes and skips.
 */
export function SwipeApp({ data }: { data: SwipeDeckData }) {
  const router = useRouter();
  const rooms = useMemo(() => data.rooms.map(withImages), [data.rooms]);
  // The query is read after hydration on a static page (the Pages route's `router.isReady`); until then neither size
  // is drawn, so v=2 never flashes compact.
  const urlSize = useSyncExternalStore(noopSubscribe, sizeInUrl, onServer);
  /** The size the fan picked with the toggle, which wins over the URL's. */
  const [picked, setSizeState] = useState<Size | null>(null);
  const size = picked ?? urlSize;
  const ctl = useSwipeController(rooms, size === "full" ? "full" : "compact");
  const [portal, setPortal] = useState<HTMLElement | null>(null);

  const viewed = useRef(false);
  useEffect(() => {
    if (!size || viewed.current) return;
    viewed.current = true;
    captureEvent(ANALYTICS_EVENTS.swipe.pageView, { signed_in: isUserSignedIn(), deck_size: rooms.length, variant: size, surface: "swipe" });
  }, [rooms.length, size]);

  // A shallow URL change, as the Pages route's `router.replace(..., { shallow: true, scroll: false })`: nothing
  // re-renders on the server, the controller keeps the fan's place.
  const setSize = useCallback((next: Size) => {
    const url = new URL(window.location.href);
    if (next === "full") url.searchParams.set("v", "2");
    else url.searchParams.delete("v");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setSizeState(next);
  }, []);

  const onKey = ctl.onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (onKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [onKey]);

  const close = useCallback(async () => {
    await ctl.voting.flush();
    router.push(lastScreenBefore("/swipe"));
  }, [ctl.voting, router]);

  return (
    <div ref={setPortal} className={`${ex.root} ${s.stage}`}>
      <SheetPortal.Provider value={portal}>
        <div className={s.app} data-skeleton-target="swipe-app">
          <header className={s.top}>
            <button type="button" className={s.iconBtn} onClick={() => void close()} aria-label="Close" data-swipe-exit>
              <X className="h-[18px] w-[18px]" aria-hidden />
            </button>
            {size ? <SizeToggle size={size} onChange={setSize} /> : <span />}
            <button type="button" className={s.iconBtn} onClick={() => ctl.setFilterOpen(true)} aria-label="Filter the deck" data-swipe-filter>
              <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden />
              {!isDefaultFilter(ctl.deck.filter) && <span className={s.dot} aria-hidden />}
            </button>
          </header>

          {size === "full" ? (
            <SwipeFull ctl={ctl} />
          ) : size === "compact" ? (
            <main className={s.compactStage}>
              <SwipeCompact ctl={ctl} />
              <p className={s.compactHint}>Swipe right to vote, left to skip.</p>
            </main>
          ) : null}
        </div>
        <SwipeOverlays ctl={ctl} />
      </SheetPortal.Provider>
    </div>
  );
}

/** Compact (what other pages embed) or full screen (v2). */
function SizeToggle({ size, onChange }: { size: Size; onChange: (size: Size) => void }) {
  return (
    <div className={s.sizeToggle} role="radiogroup" aria-label="Size">
      {(["compact", "full"] as const).map((option) => (
        <button key={option} type="button" role="radio" aria-checked={size === option} onClick={() => onChange(option)} data-swipe-size={option}>
          {option === "compact" ? "Compact" : "Full · v2"}
        </button>
      ))}
    </div>
  );
}
