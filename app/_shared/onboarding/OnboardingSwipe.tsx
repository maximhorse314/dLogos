"use client";

import React, { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Loader2 } from "lucide-react";
import ex from "@/app/_shared/styles/explore.module.css";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import { SheetPortal } from "@/app/_shared/sections/play/swipe/Sheet";
import { SwipeFull } from "@/app/_shared/sections/play/swipe/SwipeFull";
import { SwipeOverlays } from "@/app/_shared/sections/play/swipe/SwipeOverlays";
import { useSwipeController } from "@/app/_shared/sections/play/swipe/useSwipeController";
import s from "@/app/_shared/sections/play/swipe/swipe.module.css";
import { withImages } from "@/lib/swipe/swipeLogic";
import type { SwipeDeckData } from "@/lib/swipe/types";
import { useRead } from "../islands/useJson";
import { loadOnboardingSwipeDeck } from "./actions";
import { VOTE_STEP } from "./copy";
import { IconButton, StepProgress } from "./ui";

interface OnboardingSwipeProps {
  podcastIds: string[];
  xHandles: string[];
  /** Back to the speaker step. */
  onBack: () => void;
  /** Finish onboarding: called after the deck's pending votes are sent. */
  onFinish: () => void;
  /** Filled with a function that sends the pending votes, so the overlay's own close can wait on it. */
  flushRef: MutableRefObject<(() => Promise<void>) | null>;
}

/**
 * Onboarding's last step: the full-size Swipe deck (`SwipeFull`, the same controller, votes and sheets as /swipe),
 * dealt with the nominations matched to the fan's picks first and the rest of the site after them
 * (`loadOnboardingSwipeDeck`), so they can keep voting. A card opens its details sheet; the sheets portal into this
 * step, inside the overlay. Leaving (Done, Back, a link in a sheet) sends the pending vote first: the deck holds a
 * vote for a few seconds so it can be undone, and unmounting would drop it.
 */
export function OnboardingSwipe({ podcastIds, xHandles, onBack, onFinish, flushRef }: OnboardingSwipeProps) {
  const key = `onboarding-swipe:${[...podcastIds].sort().join(",")}:${[...xHandles].sort().join(",")}`;
  // Dealt once per step: re-reading on a favourite's event would reshuffle the deck under the fan's thumb.
  const read = useRead(key, () =>
    loadOnboardingSwipeDeck({ podcastIds, xHandles }).then((r) => {
      if (!r.success) throw new Error(r.message || r.error || "deck_failed");
      return r.data;
    }),
  );

  return (
    <div className="dark h-full w-full">
      {read.data ? (
        <Deck data={read.data} onBack={onBack} onFinish={onFinish} flushRef={flushRef} />
      ) : (
        <div className={`${ex.root} ${s.stage}`}>
          <div className={s.app}>
            <Header onBack={onBack} onDone={onFinish} />
            <main className={s.deck} data-onboarding-swipe={read.error ? "error" : "loading"}>
              {read.error ? (
                <p className="max-w-xs text-center text-sm text-white/60">
                  Couldn&apos;t load nominations right now. Tap Done to finish, and find them on the Explore page.
                </p>
              ) : (
                <Loader2 className="h-8 w-8 animate-spin text-white/40" aria-label="Loading nominations" />
              )}
            </main>
          </div>
        </div>
      )}
    </div>
  );
}

function Deck({ data, onBack, onFinish, flushRef }: { data: SwipeDeckData } & Omit<OnboardingSwipeProps, "podcastIds" | "xHandles">) {
  const router = useRouter();
  const rooms = useMemo(() => data.rooms.map(withImages), [data.rooms]);
  const ctl = useSwipeController(rooms, "full", "onboarding");
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const flush = ctl.voting.flush;

  useEffect(() => {
    flushRef.current = flush;
    return () => {
      flushRef.current = null;
    };
  }, [flush, flushRef]);

  const viewed = useRef(false);
  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    captureEvent(ANALYTICS_EVENTS.swipe.pageView, {
      signed_in: true,
      deck_size: rooms.length,
      matched: rooms.filter((r) => r.pick !== undefined).length,
      variant: "full",
      surface: "onboarding",
    });
  }, [rooms]);

  const onKey = ctl.onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (onKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [onKey]);

  const leave = async (then: () => void) => {
    await flush();
    then();
  };

  return (
    <div
      ref={setPortal}
      className={`${ex.root} ${s.stage}`}
      data-onboarding-swipe="ready"
      // A sheet's links (the nomination page, ask a question) leave onboarding: send the pending vote, close the
      // overlay, then go, so the page is not left covered and the vote is not dropped.
      onClickCapture={(e) => {
        const link = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
        if (!link || link.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        e.preventDefault();
        void leave(() => {
          onFinish();
          router.push(url.pathname + url.search + url.hash);
        });
      }}
    >
      <SheetPortal.Provider value={portal}>
        <div className={s.app}>
          <Header onBack={() => void leave(onBack)} onDone={() => void leave(onFinish)} />
          <SwipeFull ctl={ctl} exit={{ label: "Done", onClick: () => void leave(onFinish) }} />
        </div>
        <SwipeOverlays ctl={ctl} />
      </SheetPortal.Provider>
    </div>
  );
}

/** Back, where the fan is and Done on one row; the step's title under them with the width to itself. */
function Header({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  return (
    <header className="pb-3 pt-3 sm:pt-6" data-onboarding-swipe-head>
      <div className="grid grid-cols-[72px_minmax(0,1fr)_72px] items-center gap-2">
        <IconButton className="justify-self-start" onClick={onBack} aria-label="Back to speakers">
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </IconButton>
        <div className="flex justify-center">
          <StepProgress current={3} />
        </div>
        <button
          type="button"
          onClick={onDone}
          className="h-11 justify-self-end rounded-full bg-dld-violet px-5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition-[background-color,transform] duration-150 hover:bg-[#8f7bff] active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a594ff]"
          data-onboarding-done
        >
          Done
        </button>
      </div>
      <h1 className="mt-3 text-balance text-center font-author text-[17px] font-semibold leading-snug text-white sm:mt-4 sm:text-lg">
        {VOTE_STEP.title}
      </h1>
      <p className="mt-1 hidden text-pretty text-center text-sm text-white/55 sm:block">{VOTE_STEP.line}</p>
    </header>
  );
}
