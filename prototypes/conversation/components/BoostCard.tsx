"use client";

import React, { useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Zap } from "lucide-react";
import { toast } from "sonner";
import {
  BOOST_AMOUNT_STEPS_USD,
  BOOST_DEFAULT_INDEX,
  estimateBoostReach,
} from "@/lib/boost/constants";

const STEPS = BOOST_AMOUNT_STEPS_USD as readonly number[];

/**
 * Prototype-only twin of NominationBoostCard — same anatomy: header + "?"
 * circle, white $-amount, gold-range Radix slider with the glowing thumb,
 * and the shimmering gold reach CTA. Uses the real step ladder and reach
 * estimate from lib/boost/constants; checkout isn't wired.
 */
export function BoostCard() {
  const [stepIndex, setStepIndex] = useState(BOOST_DEFAULT_INDEX);
  const amountUsd = STEPS[stepIndex];
  const reach = estimateBoostReach(amountUsd);

  const handleBoost = () => {
    toast.message(`$${amountUsd} boost isn't wired in this prototype`, {
      description: "On the real page this opens Stripe checkout.",
      position: "bottom-right",
      duration: 3500,
    });
  };

  const explainBoost = () => {
    toast.message("What is boosting?", {
      description:
        "Boosting directly funds promotion of this conversation on social platforms — more reach, more voters.",
      position: "bottom-right",
      duration: 4000,
    });
  };

  return (
    <div className="relative rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:backdrop-blur-sm">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
          Want to make this happen faster?
        </p>
        <button
          type="button"
          aria-label="What is boosting?"
          onClick={explainBoost}
          className="flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 text-gray-500 transition-colors hover:border-gray-400 hover:text-gray-700 dark:border-dld-white/20 dark:text-gray-400 dark:hover:border-dld-white/40 dark:hover:text-gray-200"
        >
          <span className="text-xs font-semibold">?</span>
        </button>
      </div>

      <div className="mb-4 flex items-baseline gap-2">
        <span className="font-author text-4xl font-black tracking-tight text-gray-900 dark:text-white sm:text-5xl">
          ${amountUsd}
        </span>
        <span className="text-sm text-gray-500 dark:text-gray-400">boost</span>
      </div>

      <div className="mb-2 px-1">
        <SliderPrimitive.Root
          min={0}
          max={STEPS.length - 1}
          step={1}
          value={[stepIndex]}
          onValueChange={([next]) => {
            if (typeof next === "number") setStepIndex(next);
          }}
          aria-label="Boost amount"
          className="relative flex h-5 w-full touch-none select-none items-center"
        >
          <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-gray-200 dark:bg-dld-white/10">
            <SliderPrimitive.Range className="absolute h-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
          </SliderPrimitive.Track>
          <SliderPrimitive.Thumb className="block h-4 w-4 rounded-full border border-dld-gold2 bg-white shadow-[0_0_12px_rgba(244,191,76,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-gold3 focus-visible:ring-offset-1" />
        </SliderPrimitive.Root>
      </div>
      <div className="mb-4 flex items-center justify-between text-xs text-gray-500 dark:text-gray-500">
        <span>${STEPS[0]}</span>
        <span>${STEPS[STEPS.length - 1].toLocaleString()}</span>
      </div>

      <button
        type="button"
        onClick={handleBoost}
        className="font-author group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-lg bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 text-[15px] font-semibold text-dld-black shadow-[0_4px_18px_-4px_rgba(255,204,95,0.55)] ring-1 ring-dld-gold3/60 ring-offset-0 transition-all duration-200 hover:shadow-[0_6px_24px_-4px_rgba(255,204,95,0.75)] active:scale-[0.98]"
      >
        {/* shimmer overlay — sweeps on hover, same as the real card */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/55 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
        />
        <span className="relative z-10 flex items-center gap-2">
          <Zap className="h-4 w-4" fill="currentColor" aria-hidden />
          Reach ~{reach.toLocaleString()} new people
        </span>
      </button>
    </div>
  );
}
