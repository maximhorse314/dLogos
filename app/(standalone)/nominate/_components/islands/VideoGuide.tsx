"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import s from "../nominate.module.css";

/**
 * What to say on camera, beside the video box (under it on a phone).
 *
 * Text only, never a control: the box stays the one place with buttons. The
 * prompts fade in one after another when the tab opens. While recording it
 * turns into a cue card: one prompt is lit at a time, moving on every
 * CUE_SECONDS of the take's own clock, so it follows the recording rather than
 * a timer of its own. Under reduced motion it is a plain, still list.
 *
 * The lit prompt is styling only (no live region), so a screen reader is not
 * read a new line every few seconds.
 */

export const CUE_SECONDS = 8;

/** The prompt that names the pair (`videoPrompts`). */
const WHY = 1;

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

export function videoPrompts(guestName?: string, showName?: string): string[] {
  const why = guestName && showName ? `Why ${guestName} on ${showName}? Give your reason.` : "Why this guest on this show? Give your reason.";
  return [
    "Say who you are, in one line.",
    why,
    "Ask the one question you want answered.",
    "Keep it under a minute. Talk like you would to a friend.",
  ];
}

export function VideoGuide({
  live,
  seconds,
  guestName,
  showName,
  pending = false,
}: {
  /** True while the camera is recording. */
  live: boolean;
  /** The take's elapsed seconds, from the recorder. */
  seconds: number;
  guestName?: string;
  showName?: string;
  /** The pair is not known yet (Shape's frame before its data): the prompt that names it pulses. */
  pending?: boolean;
}) {
  const reduced = useReducedMotion();
  const prompts = videoPrompts(guestName, showName);
  const cue = live && !reduced ? Math.floor(seconds / CUE_SECONDS) % prompts.length : -1;

  return (
    <aside className={s.videoGuide} data-video-guide={cue >= 0 ? "cue" : "list"} aria-label="What to say">
      <p className={s.videoGuideTitle}>{live ? "Your cues" : "What makes a good video"}</p>
      <ol className={s.videoGuideList}>
        {prompts.map((prompt, i) => (
          <li
            key={i}
            className={s.videoGuideItem}
            data-cue={cue < 0 ? undefined : i === cue ? "on" : "off"}
            style={{ "--i": i } as CSSProperties}
          >
            <span className={s.videoGuideNum} aria-hidden="true">
              {i + 1}
            </span>
            <span>{pending && i === WHY ? <TextBone text="Why Demis Hassabis on Lex Fridman Podcast? Give your reason." /> : prompt}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
