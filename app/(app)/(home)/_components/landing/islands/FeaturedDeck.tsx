"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useHorizontalSwipe } from "@/app/_shared/islands/useHorizontalSwipe";
import s from "../landing.module.css";

/**
 * The featured-nominations carousel — `FeaturedNominations.tsx`'s deck, as the
 * one island it needs. Every slide is server-rendered and handed in; this owns
 * which one is active (4s, paused on hover/focus, held under reduced motion),
 * the dots and a sideways swipe. Slides stay mounted and grid-stacked, so the
 * stage is as tall as its tallest card and advancing never moves the page.
 */
const SLIDE_MS = 4000;

export interface FeaturedSlide {
  key: string;
  label: string;
  content: ReactNode;
}

export function FeaturedDeck({ slides, revealClass }: { slides: FeaturedSlide[]; revealClass: string }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const swipe = useHorizontalSwipe(
    () => setIndex((i) => (i + count - 1) % count),
    () => setIndex((i) => (i + 1) % count),
  );

  useEffect(() => {
    if (paused || count <= 1) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => window.clearInterval(id);
  }, [paused, count]);

  return (
    <div
      className={`${s.fnStage} ${s.reveal}`}
      data-reveal={revealClass}
      role="region"
      aria-label="Featured nomination"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className={s.fnDeck} {...(count > 1 ? swipe : {})}>
        {slides.map((slide, i) => (
          <article
            key={slide.key}
            className={i === index ? `${s.fnCard} ${s.fnCardActive}` : s.fnCard}
            aria-hidden={i !== index}
            // Inactive slides are `visibility: hidden` in CSS, which also takes
            // their links out of the tab order.
            inert={i !== index}
            role="group"
            aria-roledescription="slide"
            aria-label={slide.label}
          >
            {slide.content}
          </article>
        ))}
      </div>

      {count > 1 && (
        <div className={s.fnDots} role="tablist" aria-label="Choose a featured nomination">
          {slides.map((slide, i) => (
            <button
              key={slide.key}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={slide.label}
              className={i === index ? `${s.fnDot} ${s.fnDotActive}` : s.fnDot}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
