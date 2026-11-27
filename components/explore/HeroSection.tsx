"use client";

import { useEffect, useRef, useState } from "react";
import { HeroVisualGrid } from "./HeroVisualGrid";

// All phrases must fit on ~2 lines at the headline size.
// Keep them short — max ~25 chars to avoid layout shift.
const ROTATING_PHRASES = [
  "that matter",
  "that move people",
  "that spark change",
  "worth having",
  "the world needs",
  "that make history",
  "that shift culture",
];

export function HeroSection() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [animState, setAnimState] = useState<"visible" | "exiting" | "entering">("visible");

  // Mouse-follow ambient glow
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${((e.clientX - rect.left) / rect.width) * 100}%`);
      el.style.setProperty("--my", `${((e.clientY - rect.top) / rect.height) * 100}%`);
    };
    el.addEventListener("mousemove", onMove);
    return () => el.removeEventListener("mousemove", onMove);
  }, []);

  // Rotate phrases
  useEffect(() => {
    const interval = setInterval(() => {
      setAnimState("exiting");
      setTimeout(() => {
        setPhraseIndex((prev) => (prev + 1) % ROTATING_PHRASES.length);
        setAnimState("entering");
        setTimeout(() => setAnimState("visible"), 50);
      }, 400);
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden -mx-4 sm:-mx-6 lg:-mx-7 px-6 sm:px-6 lg:px-7"
      style={{ "--mx": "30%", "--my": "40%" } as React.CSSProperties}
    >
      {/* Floating knowledge graph */}
      <HeroVisualGrid />

      {/* Content */}
      <div className="relative min-h-[320px] md:min-h-[440px] lg:min-h-[500px] flex flex-col justify-center py-16 md:py-24 lg:py-32 md:max-w-[55%]">
        {/* Headline — serif, massive, left-aligned */}
        <h1
          className="font-author font-semibold tracking-tight leading-[0.95] mb-6 md:mb-7 text-gray-900 dark:text-white"
          style={{ fontSize: "clamp(2.75rem, 6vw, 5.5rem)", letterSpacing: "-0.02em" }}
        >
          Shape the
          <br />
          conversations
          <br />
          {/* Fixed-height container so rotating text never shifts layout */}
          <span className="inline-block relative" style={{ minHeight: "1.4em", fontSize: "0.85em" }}>
            <span
              className="inline-block font-playfair italic bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent pl-[0.05em] pr-[0.15em] pb-[0.15em] -ml-[0.05em] -mr-[0.15em] -mb-[0.15em]"
              style={{
                opacity: animState === "exiting" ? 0 : 1,
                transform: animState === "exiting"
                  ? "translateY(-0.3em)"
                  : animState === "entering"
                    ? "translateY(0.3em)"
                    : "translateY(0)",
                transition: "opacity 0.4s ease, transform 0.4s ease",
              }}
            >
              {ROTATING_PHRASES[phraseIndex]}
            </span>
          </span>
        </h1>

        {/* Subtitle */}
        <p
          className="text-gray-500 dark:text-gray-400 leading-relaxed max-w-lg"
          style={{ fontSize: "clamp(1.05rem, 1.4vw, 1.25rem)" }}
        >
          <span className="hidden sm:inline">
            Support calls for dialogue from podcast listeners around the world. Vote for guests you
            want to hear, suggest topics and questions, pledge capital to strengthen the signal, and
            rally support to make the next great episode happen.
          </span>
          <span className="sm:hidden">Nominate the guests. Curate the questions. Vote for the conversations you want to hear.</span>
        </p>
      </div>
    </div>
  );
}
