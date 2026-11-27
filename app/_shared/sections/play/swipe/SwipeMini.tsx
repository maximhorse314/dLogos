"use client";

import React, { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import ex from "@/app/_shared/styles/explore.module.css";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useSeenOnce } from "@/hooks/useSeenOnce";
import { captureEvent } from "@/utils/analytics";
import { isUserSignedIn } from "@/utils/userStorage";
import { SheetPortal } from "./Sheet";
import { SwipeCompact } from "./SwipeCompact";
import { SwipeOverlays } from "./SwipeOverlays";
import { withImages } from "@/lib/swipe/swipeLogic";
import { useIdleRotation } from "./useIdleRotation";
import { useSwipeController } from "./useSwipeController";
import { useSettledAndIdle } from "@/app/_shared/islands/warmImages";
import s from "./swipe.module.css";
import type { SwipeDeckData, SwipeSurface } from "@/lib/swipe/types";

interface SwipeMiniProps {
  /** The deck, read on the server (`loadSwipeDeckFor`): the whole site's, or a page's own. Null when that read failed. */
  data: SwipeDeckData | null;
  /** Where the deck is shown, on its analytics and on its votes' surface. */
  surface?: SwipeSurface;
  /** "page" follows the app theme (the page's live modules all do); "dark" forces the dark look. */
  tone?: "page" | "dark";
  /** Where the expand button goes. Null hides it. */
  expandHref?: string | null;
}

/**
 * The compact Swipe, for any page: its deck comes from the server, it votes through the same path
 * as /swipe, and opens its sheets in a layer on <body> that wears the site tokens. A sheet inside the
 * host page could be trapped by an ancestor's transform and would lose the tokens outside the
 * site-token root (g106). Its keys only work while it has focus, so it never takes the arrow keys
 * from the page around it.
 */
export function SwipeMini({ data, surface = "swipe", tone = "page", expandHref = "/swipe?v=2" }: SwipeMiniProps) {
  const toneClass = tone === "dark" ? "dark" : "";
  if (!data) {
    return (
      <div className={toneClass}>
        <div className={`${ex.root} ${s.miniRoot}`} data-swipe-embed="unavailable">
          <div className={s.miniEnd}>
            <div className={s.miniEndSub}>Couldn&apos;t load nominations right now. Reload the page to try again.</div>
          </div>
        </div>
      </div>
    );
  }
  if (data.rooms.length === 0) return null;
  return <MiniDeck data={data} expandHref={expandHref} surface={surface} toneClass={toneClass} />;
}

function MiniDeck({ data, expandHref, surface, toneClass }: { data: SwipeDeckData; expandHref: string | null; surface: SwipeSurface; toneClass: string }) {
  const rooms = useMemo(() => data.rooms.map(withImages), [data.rooms]);
  // Seen, not mounted: an embed below the fold is on the page long before anyone looks at it.
  const root = useRef<HTMLDivElement | null>(null);
  const ctl = useSwipeController(rooms, "embed", surface, useSettledAndIdle(root));
  const [host, setHost] = useState<HTMLElement | null>(null);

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
      <BodyLayer className={`${ex.root} ${s.portalHost}`} wrapperClass={toneClass} hostRef={setHost} />
    </div>
  );
}

const noopSubscribe = () => () => {};

/**
 * A layer on <body>, for the embed's sheets, receipt toast and milestone moment. Removed with the embed. A dark
 * embed's layer sits inside a `.dark` wrapper: the site dark tokens are keyed on an ANCESTOR (`.dark .root`), so
 * the class on the layer itself would do nothing.
 */
function BodyLayer({ className, wrapperClass, hostRef }: { className: string; wrapperClass: string; hostRef: (el: HTMLElement | null) => void }) {
  // There is no <body> on the server: the layer is added once the page is in the browser.
  const onClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!onClient) return null;
  return createPortal(
    <div className={wrapperClass || undefined}>
      <div ref={hostRef} className={className} data-swipe-layer="" />
    </div>,
    document.body
  );
}
