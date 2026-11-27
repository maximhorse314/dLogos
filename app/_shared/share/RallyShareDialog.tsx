"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { RallyStep, type RallyShareSubject } from "./RallyStep";
import { useSheetDismiss } from "./useSheetDismiss";
import m from "./shareSheet.module.css";

/**
 * `UniversalShare` in its direct-rally mode, for the App Router: the share
 * sheet a podcast page (the show, a nominee, a topic, an episode, a fan, a
 * highlight) and a profile (speaker or fan) open. Every App Router caller
 * jumps straight to the rally step, so the vote / shape steps, the stepper and
 * Back are not carried; the header, the step body (`RallyStep`) and the frame
 * (a centred card ≥ sm, a bottom sheet below with drag-to-dismiss) keep the
 * original's markup and copy.
 *
 * The sheet's card (`RallyStep` → `ShareImagePreview`) asks the server for the
 * stored share card the link unfurls to when the sheet opens, fire and forget.
 *
 * `voteResult` / `shapeResult` are the original's `shareNominee` / `shareTopic`.
 */
export function RallyShareDialog({ onClose, ...subject }: RallyShareSubject & { onClose: () => void }) {
  useSheetDismiss(onClose, { pin: false });

  const { title, subtitle } = rallyHeading(subject);
  const content = (
    <>
      {/* Title shares the X's row so the sheet doesn't spend a blank line on it (mobile ask). */}
      <div className="flex items-start gap-3 px-5 pt-5 pb-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-author font-bold text-xl text-gray-900 dark:text-white">{title}</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{subtitle}</p>
        </div>
        {/* 40px hit area; the negative margins keep the icon where it sat before, level with the title. */}
        <button
          onClick={onClose}
          aria-label="Close"
          className="flex-shrink-0 -mt-1.5 -mr-2.5 w-10 h-10 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <RallyStep {...subject} onDone={onClose} />
    </>
  );

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col" role="dialog" aria-modal="true" aria-label={title}>
      {/* Backdrop — click-to-dismiss disabled; use X or Escape to close */}
      <div className="fixed inset-0 bg-black/50 dark:bg-black/60" />

      {/* Desktop Modal (sm and up) */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <div
          className={`${m.card} relative max-w-xl w-full rounded-2xl bg-white dark:bg-[#0e0b16] border border-gray-200 dark:border-dld-white/10 shadow-2xl dark:shadow-none max-h-[90vh] overflow-y-auto pointer-events-auto`}
          onClick={(e) => e.stopPropagation()}
        >
          {content}
        </div>
      </div>

      {/* Mobile Bottom Sheet (below sm) */}
      <MobileSheet onClose={onClose}>{content}</MobileSheet>
      <LazyToaster />
    </div>,
    document.body,
  );
}

/**
 * The bottom sheet, dragged down by its handle only (the content scrolls): it
 * follows the finger at half speed (the original's elastic 0.5) and closes past
 * 120px or on a fast flick, else settles back.
 */
function MobileSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; t: number; lastY: number; lastT: number } | null>(null);
  // Unset while the enter animation runs; once dragged, the animation never replays.
  const [motion, setMotion] = useState<"dragging" | "settling" | "rest" | undefined>(undefined);

  const move = (dy: number) => {
    if (ref.current) ref.current.style.transform = dy > 0 ? `translateY(${dy * 0.5}px)` : "";
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, t: e.timeStamp, lastY: e.clientY, lastT: e.timeStamp };
    setMotion("dragging");
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    move(e.clientY - d.y);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const offset = e.clientY - d.y;
    const dt = Math.max(1, e.timeStamp - d.t);
    const velocity = (offset / dt) * 1000;
    if (offset > 120 || velocity > 500) {
      onClose();
      return;
    }
    setMotion("settling");
    move(0);
  };

  return (
    <div
      ref={ref}
      data-motion={motion}
      onTransitionEnd={(e) => e.target === e.currentTarget && setMotion("rest")}
      className={`${m.drawer} sm:hidden fixed inset-x-0 bottom-0 rounded-t-2xl bg-white dark:bg-[#0e0b16] border-t border-gray-200 dark:border-dld-white/10 min-h-[72vh] max-h-[90vh] overflow-y-auto pb-safe pointer-events-auto flex flex-col`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Drag handle: a comfortable touch target without a chunkier bar. */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="flex justify-center pt-3 pb-2 cursor-grab active:cursor-grabbing touch-none"
      >
        <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
      </div>
      {children}
    </div>
  );
}

/** `UniversalShare`'s rally-step title and subtitle per share subject. */
function rallyHeading({ podcast, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan }: RallyShareSubject) {
  if (shareEpisode)
    return { title: "Share this episode", subtitle: "One good episode can change everything — send it to someone who needs to hear it" };
  if (shareContributor) return { title: "Give credit where it's due", subtitle: "Help them earn the recognition they deserve" };
  if (shareHighlight) return { title: "Share this moment", subtitle: "Highlights like this are what make communities worth joining" };
  if (shareSpeaker)
    return { title: `Share ${shareSpeaker.name}`, subtitle: "Help others discover them and vote for the conversations that matter" };
  if (shareFan) return { title: `Share ${shareFan.name}'s profile`, subtitle: "Let your network know who's helping shape the podcasts they love" };
  return sharePodcast
    ? { title: `Share ${podcast?.name ?? "this podcast"}`, subtitle: "Help grow the community — every share brings in new voices" }
    : { title: "Rally your friends", subtitle: "Every share gets this conversation closer to happening" };
}
