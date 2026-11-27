"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ex from "@/components/explore-delphi/explore.module.css";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useSeenOnce } from "@/hooks/useSeenOnce";
import { captureEvent } from "@/utils/analytics";
import { isUserSignedIn } from "@/utils/userStorage";
import { SheetPortal } from "./Sheet";
import { SwipeCompact } from "./SwipeCompact";
import { SwipeOverlays } from "./SwipeOverlays";
import { withImages } from "./swipeLogic";
import { useIdleRotation } from "./useIdleRotation";
import { useSwipeController } from "./useSwipeController";
import { useSwipeDeckQuery } from "./useSwipeDeckQuery";
import s from "./swipe.module.css";
import type { SwipeDeckData, SwipeScope, SwipeSurface } from "./types";

interface SwipeMiniProps {
  /** The deck, when the page already has it. Otherwise it is read from GET /api/v2/swipe/deck. */
  initialData?: SwipeDeckData;
  /** Which nominations: the whole site by default, or a page's own (its show, its person, a show's other guests). */
  scope?: SwipeScope;
  /** Where the deck is shown, on its analytics and on its votes' surface. */
  surface?: SwipeSurface;
  /** "page" follows the app theme (the page's live modules all do); "dark" forces the dark look. */
  tone?: "page" | "dark";
  /** Where the expand button goes. Null hides it. */
  expandHref?: string | null;
  /** Told how many nominations the deck holds once it has them, so a host can hide an empty one. */
  onRooms?: (count: number) => void;
}

/**
 * The compact Swipe, for any page: drop in `<SwipeMini />`. It reads its own
 * deck, votes through the same path as /swipe, and opens its sheets in a layer
 * on <body> that wears the delphi tokens. A sheet inside the host page could
 * be trapped by an ancestor's transform and would lose the tokens outside the
 * delphi root (g106). Its keys only work while it has focus, so it never takes
 * the arrow keys from the page around it. Needs a QueryClientProvider, which
 * every page inside the app layout has (a bare page must bring its own, g149).
 */
export function SwipeMini({ initialData, scope, surface = "swipe", tone = "page", expandHref = "/swipe?v=2", onRooms }: SwipeMiniProps) {
  const { data, isError, refetch } = useSwipeDeckQuery(initialData, scope);
  const count = data?.rooms.length;
  useEffect(() => {
    if (count !== undefined) onRooms?.(count);
  }, [count, onRooms]);
  const toneClass = tone === "dark" ? "dark" : "";
  if (!data) {
    return (
      <div className={toneClass}>
        <div className={`${ex.root} ${s.miniRoot}`} data-swipe-embed="loading">
          {isError ? (
            <div className={s.miniEnd}>
              <div className={s.miniEndSub}>Couldn&apos;t load nominations right now.</div>
              <button type="button" className={s.miniRetry} onClick={() => void refetch()}>
                Try again
              </button>
            </div>
          ) : (
            <div className={s.mini}>
              <div className={s.miniStack}>
                <div className={s.miniGhost} aria-hidden>
                  <div className={s.ghostPhoto} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
  if (data.rooms.length === 0) return null;
  return <MiniDeck data={data} expandHref={expandHref} surface={surface} toneClass={toneClass} />;
}

function MiniDeck({ data, expandHref, surface, toneClass }: { data: SwipeDeckData; expandHref: string | null; surface: SwipeSurface; toneClass: string }) {
  const rooms = useMemo(() => data.rooms.map(withImages), [data.rooms]);
  const ctl = useSwipeController(rooms, "embed", surface);
  const host = useBodyLayer(`${ex.root} ${s.portalHost}`, toneClass);

  // Seen, not mounted: an embed below the fold is on the page long before anyone looks at it.
  const root = useRef<HTMLDivElement | null>(null);
  useSeenOnce(root, () => {
    captureEvent(ANALYTICS_EVENTS.swipe.pageView, { signed_in: isUserSignedIn(), deck_size: rooms.length, variant: "embed", surface });
  });
  // Until the fan touches it, the deck turns on its own every few seconds, like the page's Spin at rest.
  const { leaving } = useIdleRotation(ctl, root);

  return (
    <div className={toneClass}>
      <div
        ref={root}
        className={`${ex.root} ${s.miniRoot}`}
        tabIndex={0}
        aria-label="Swipe nominations: right arrow votes, left arrow skips, space shuffles"
        onKeyDown={(e) => {
          if (ctl.onKey(e.nativeEvent)) e.preventDefault();
        }}
        data-swipe-embed="ready"
        data-swipe-surface={surface}
      >
        <SheetPortal.Provider value={host}>
          <SwipeCompact ctl={ctl} expandHref={expandHref ?? undefined} leaving={leaving} />
          {host && createPortal(<SwipeOverlays ctl={ctl} />, host)}
        </SheetPortal.Provider>
      </div>
    </div>
  );
}

/**
 * A layer on <body>, for the embed's sheets, receipt toast and milestone moment. Removed with the embed. A dark
 * embed's layer sits inside a `.dark` wrapper: the delphi dark tokens are keyed on an ANCESTOR (`.dark .root`), so
 * the class on the layer itself would do nothing.
 */
function useBodyLayer(className: string, wrapperClass: string): HTMLElement | null {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const outer = document.createElement("div");
    if (wrapperClass) outer.className = wrapperClass;
    const el = document.createElement("div");
    el.className = className;
    el.setAttribute("data-swipe-layer", "");
    outer.appendChild(el);
    document.body.appendChild(outer);
    setLayer(el);
    return () => {
      outer.remove();
    };
  }, [className, wrapperClass]);
  return layer;
}
