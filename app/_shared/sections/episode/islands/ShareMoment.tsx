"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Scissors } from "lucide-react";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { ACTION_BUTTON, ACTION_IDLE, type EpisodeActionLook } from "../primitives";
import { getCurrentSeconds } from "./player";

const MomentPopover = dynamic(() => import("./MomentPopover"), { ssr: false });

/**
 * "Share this moment" — `ShareMomentButton`'s trigger. The button is all that
 * ships with the page; the popover (card renderer, themes, `useShare`) loads on
 * first open, opened at the current playhead. `look="icon"` is the secondary
 * icon button (its label a tooltip), for an episode shown inside another page.
 */
export function ShareMoment({
  look = "pill",
  ...props
}: {
  episode: { id: string; title: string; slug: string };
  podcast: { slug: string; name: string };
  look?: EpisodeActionLook;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(0);

  const button = (
    <button
      type="button"
      onClick={() => {
        setStart(Math.max(0, Math.floor(getCurrentSeconds())));
        setOpen((o) => !o);
      }}
      aria-label="Share this moment"
      aria-expanded={open}
      className={`${ACTION_BUTTON[look]} ${ACTION_IDLE}`}
    >
      <Scissors className={`h-4 w-4 transition-transform duration-300 ${open ? "-rotate-45 text-dld-violet" : ""}`} />
      {look === "pill" && <span>Share this moment</span>}
    </button>
  );

  return (
    <div className="relative">
      {look === "icon" ? <HoverTip label="Share this moment">{button}</HoverTip> : button}
      {open && <MomentPopover key={start} startSeconds={start} {...props} />}
    </div>
  );
}
