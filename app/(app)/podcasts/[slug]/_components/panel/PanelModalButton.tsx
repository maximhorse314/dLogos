"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import type { PodcastEvent } from "@/constants/podcastEvents";
import { cn } from "@/utils/utils";
import { PanelForm } from "./PanelForm";
import { EventWhen } from "./EventWhen";

/**
 * The podcast page banner's button ("Ask the panel", "Send a question"): opens
 * the event's form in a modal, so the page keeps its space.
 *
 * Built like the site's sign-in sheet (`SignInDialog`) rather than on a Radix
 * dialog: the thank-you can open the favorites picker, which portals to the body
 * after this opens, and a Radix focus trap would leave that picker unclickable.
 * Here the page behind is made inert at open time only, so anything mounted
 * later stays live. Closes on the X or Escape, not on a backdrop tap, which
 * would throw away a half-typed question.
 */
export function PanelModalButton({
  event,
  podcastSlug,
  podcastArt,
}: {
  event: PodcastEvent;
  podcastSlug: string;
  podcastArt?: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "primary", size: "sm" }), "inline-flex h-11 w-full items-center justify-center rounded-xl px-5 text-[15px] font-medium sm:w-auto")}
      >
        <span className="relative z-10">{event.askButton}</span>
      </button>
      {open && <PanelModal event={event} podcastSlug={podcastSlug} podcastArt={podcastArt} onClose={() => setOpen(false)} />}
    </>
  );
}

function PanelModal({
  event,
  podcastSlug,
  podcastArt,
  onClose,
}: {
  event: PodcastEvent;
  podcastSlug: string;
  podcastArt?: string | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const root = rootRef.current;
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const behind = Array.from(document.body.children).filter((el) => el !== root && !el.hasAttribute("inert"));
    behind.forEach((el) => el.setAttribute("inert", ""));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey, true);
      behind.forEach((el) => el.removeAttribute("inert"));
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return createPortal(
    <div ref={rootRef} role="presentation" className="fixed inset-0 z-[150] flex items-end justify-center bg-black/50 sm:items-center sm:p-6">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="panel-modal"
        className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 text-dld-text shadow-xl outline-none dark:bg-[#0e0b16] sm:max-w-2xl sm:rounded-2xl sm:p-7"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-dld-goldInk">{event.kicker}</p>
            <h2 id={titleId} className="mt-1 font-author text-[22px] font-medium leading-tight">
              {event.title}
            </h2>
            <p className="mt-1 text-[14px] text-dld-textSoft">
              <EventWhen event={event} />
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-dld-textMute transition-colors hover:bg-dld-btn2 hover:text-dld-text"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <PanelForm event={event} podcastSlug={podcastSlug} podcastArt={podcastArt} source="widget" onLeave={onClose} />
      </div>
    </div>,
    document.body,
  );
}
