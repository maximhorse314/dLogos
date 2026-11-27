"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronUp } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import { SiteLink } from "../../../primitives/SiteLink";

const ROTATE_MS = 4500;

/**
 * The closer band's rotating speaker » show pair — the one moving part of
 * `components/explore-delphi/CloserBand.tsx`. Every slide is server-rendered
 * and handed in as a node; this island only decides which shows, pauses on
 * hover/focus/press (a touch device fires no mouseenter, so press is tracked
 * too), and holds the first pair under reduced motion. The anchor is a stable
 * node and only its contents are keyed, so a press that straddles a tick still
 * dispatches its click.
 */
export function CloserPair({ hrefs, labels, slides }: { hrefs: string[]; labels: string[]; slides: ReactNode[] }) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const paused = hovered || pressed;
  const count = slides.length;

  useEffect(() => {
    if (paused || count < 2) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => window.clearInterval(id);
  }, [paused, count]);

  if (count === 0) return null;
  const i = index % count;

  return (
    <SiteLink
      href={hrefs[i]}
      className={s.closerPairLink}
      aria-label={labels[i]}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
    >
      {/* Keyed here, not on the anchor: the pair remounts on every tick (the
          entrance replays), the anchor under the fan's finger does not. */}
      <div key={i} className={s.closerPairBody}>
        {slides[i]}
      </div>
      <span className={s.closerHoverCta} aria-hidden="true">
        <ChevronUp size={16} strokeWidth={2.5} />
        Vote for this conversation
      </span>
    </SiteLink>
  );
}
