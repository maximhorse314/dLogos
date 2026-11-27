"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { PlacementView } from "../PlacementView";

/**
 * `PlacementView`, turning: it turns by itself while it is on screen, every few seconds, and stops
 * for good at the first click or key. Pausing is one CSS state for the bar and the turn, so hover,
 * keyboard focus, an off-screen frame, a hidden tab and reduced motion all hold it still. Loaded
 * late by `LazyPlacementViewer` (`lazy.tsx`); until then the server's first placement is on screen.
 */
export function PlacementViewer(props: Omit<ComponentProps<typeof PlacementView>, "index" | "touched" | "cycling" | "controls">) {
  const [index, setIndex] = useState(0);
  const [touched, setTouched] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [held, setHeld] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const count = Math.min(props.placements.length, props.views.length);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pick = (i: number, focus = false) => {
    setTouched(true);
    setIndex(i);
    if (focus) tabRefs.current[i]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (e.key in keys) {
      e.preventDefault();
      pick((index + keys[e.key] + count) % count, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      pick(0, true);
    } else if (e.key === "End") {
      e.preventDefault();
      pick(count - 1, true);
    }
  };

  return (
    <PlacementView
      {...props}
      index={index}
      touched={touched}
      cycling={!touched && onScreen && !held}
      controls={{
        rootRef,
        tabRef: (i) => (node) => {
          tabRefs.current[i] = node;
        },
        onPick: (i) => pick(i),
        onKeyDown,
        onHold: setHeld,
        onBlur: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
        },
        onTurn: () => setIndex((cur) => (cur + 1) % count),
      }}
    />
  );
}
