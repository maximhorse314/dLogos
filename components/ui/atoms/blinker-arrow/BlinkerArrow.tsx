import React from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { cn } from "@/utils/utils";

export interface BlinkerArrowProps {
  /** Size variant */
  size?: "sm" | "md" | "lg";
  /** Direction of the arrow */
  direction?: "right" | "down";
  /** Animation duration in ms */
  duration?: number;
  /**
   * Phase offset in ms. Chain arrows in a row by giving each successive one a
   * larger delay so the swoosh reads as one continuous sweep down the line
   * rather than every arrow firing at once.
   */
  delay?: number;
  /** Colour of the swoosh. "green" marks a flow of money to a beneficiary. */
  tone?: "gold" | "green";
  /** Custom className */
  className?: string;
}

const sizeClasses = {
  sm: "w-4 h-4",
  md: "w-6 h-6",
  lg: "w-8 h-8",
};

const overlapClassesHorizontal = {
  sm: "-ml-2.5",
  md: "-ml-4",
  lg: "-ml-5",
};

const overlapClassesVertical = {
  sm: "-mt-2.5",
  md: "-mt-4",
  lg: "-mt-5",
};

/**
 * Animated arrow indicator with a gold swoosh effect like the primary button.
 * Used to show direction/flow between two elements.
 */
const toneClasses = {
  gold: { muted: "text-amber-600/40 dark:text-dld-goldInk/25", bright: "text-amber-700 dark:text-dld-goldInk" },
  green: { muted: "text-emerald-600/40 dark:text-emerald-400/25", bright: "text-emerald-600 dark:text-emerald-400" },
};

export function BlinkerArrow({
  size = "lg",
  direction = "right",
  duration = 5000,
  delay = 0,
  tone = "gold",
  className,
}: BlinkerArrowProps) {
  const isVertical = direction === "down";
  const toneClass = toneClasses[tone];
  const ChevronIcon = isVertical ? ChevronDown : ChevronRight;
  const overlapClasses = isVertical ? overlapClassesVertical : overlapClassesHorizontal;
  
  // Mask gradient direction changes based on arrow direction
  const maskGradient = isVertical
    ? "linear-gradient(180deg, transparent 0%, black 15%, black 35%, transparent 50%, transparent 100%)"
    : "linear-gradient(90deg, transparent 0%, black 15%, black 35%, transparent 50%, transparent 100%)";

  // The sweep runs on the compositor: a band six arrows long (the 3-arrow mask
  // tile, twice) slides along the axis with a transform while its content slides
  // back, so the bright chevrons stay put under a moving window. Animating
  // `mask-position` instead repainted the arrow on every frame. One tile per half
  // duration is the old 300% mask's speed; `delay` still shifts the phase.
  const axis = isVertical ? "Y" : "X";
  const along = isVertical ? "height" : "width";
  const across = isVertical ? "width" : "height";
  const sweep = (name: string) => ({
    animation: `${name}${axis} calc(var(--swoosh-duration, 5000ms) / 2) linear infinite`,
    // Only the first iteration is delayed; the phase offset then persists
    // for every subsequent loop, which is what chains the arrows.
    animationDelay: delay ? `${delay}ms` : undefined,
  });

  return (
    <div
      className={cn(
        "relative",
        isVertical ? "flex flex-col items-center" : "flex items-center",
        className
      )}
      style={
        {
          "--swoosh-duration": `${duration}ms`,
        } as React.CSSProperties
      }
    >
      {/* Base chevrons - muted */}
      <ChevronIcon className={cn(sizeClasses[size], toneClass.muted)} />
      <ChevronIcon className={cn(sizeClasses[size], overlapClasses[size], toneClass.muted)} />

      {/* Highlighted chevrons under the moving swoosh window */}
      <div className="absolute inset-0 overflow-hidden">
        <div
          className="absolute left-0 top-0"
          style={{
            [along]: "600%",
            [across]: "100%",
            maskImage: maskGradient,
            WebkitMaskImage: maskGradient,
            maskSize: isVertical ? "100% 50%" : "50% 100%",
            WebkitMaskSize: isVertical ? "100% 50%" : "50% 100%",
            maskRepeat: isVertical ? "repeat-y" : "repeat-x",
            WebkitMaskRepeat: isVertical ? "repeat-y" : "repeat-x",
            ...sweep("blinkerBand"),
          }}
        >
          <div
            className={isVertical ? "flex flex-col items-center" : "flex items-center"}
            style={{ [along]: "calc(100% / 6)", [across]: "100%", ...sweep("blinkerBandInner") }}
          >
            <ChevronIcon className={cn(sizeClasses[size], toneClass.bright)} />
            <ChevronIcon className={cn(sizeClasses[size], overlapClasses[size], toneClass.bright)} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default BlinkerArrow;
