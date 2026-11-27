"use client";

import React, { useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BOOST_AMOUNT_STEPS_USD, BOOST_DEFAULT_INDEX } from "@/lib/boost/constants";
import type { DebateData, Side } from "./types";
import { estimateReturn, sideGradient } from "./sideTokens";

const STEPS = BOOST_AMOUNT_STEPS_USD as readonly number[];

interface BoostStakePanelProps {
  data: DebateData;
  side: Side;
  /** Called after a successful stake. For the prototype this drives the share modal +
   *  ?staked= URL state. The Stripe round-trip (when configured) happens inside the
   *  panel and redirects away before this fires. */
  onConfirm: (amountUsd: number) => void;
  onCancel: () => void;
}

export function BoostStakePanel({ data, side, onConfirm, onCancel }: BoostStakePanelProps) {
  const [stepIndex, setStepIndex] = useState<number>(
    BOOST_DEFAULT_INDEX >= 0 ? BOOST_DEFAULT_INDEX : 0
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const amountUsd = STEPS[stepIndex] ?? STEPS[0];
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const potUsdA = data.potCentsA / 100;
  const potUsdB = data.potCentsB / 100;
  const projectedReturn = estimateReturn({
    stakeUsd: amountUsd,
    pickedSide: side,
    potUsdA,
    potUsdB,
    winnersPct: data.payout.winnersPct,
  });
  const gradient = sideGradient(side);

  return (
    <div
      className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900/80"
      style={{ boxShadow: `0 0 0 1px ${side === "A" ? "rgba(225,29,72,0.25)" : "rgba(37,99,235,0.25)"}` }}
    >
      <div className="flex items-baseline justify-between">
        <div className="text-sm font-semibold text-neutral-900 dark:text-white">
          Backing <span className="text-neutral-900 dark:text-white">{speaker.name}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
        >
          Change side
        </button>
      </div>

      <div className="mt-4 text-5xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
        ${amountUsd}
      </div>

      <SliderPrimitive.Root
        value={[stepIndex]}
        onValueChange={(v) => setStepIndex(v[0] ?? 0)}
        min={0}
        max={STEPS.length - 1}
        step={1}
        className="relative mt-5 flex h-5 w-full touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-1.5 grow rounded-full bg-neutral-200 dark:bg-neutral-800">
          <SliderPrimitive.Range
            className="absolute h-full rounded-full"
            style={{ background: gradient }}
          />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label="Stake amount"
          className="block h-5 w-5 rounded-full border-2 border-white shadow"
          style={{ background: gradient }}
        />
      </SliderPrimitive.Root>

      <div className="mt-4 rounded-lg bg-neutral-100 p-4 text-sm dark:bg-neutral-950">
        <div className="text-neutral-700 dark:text-neutral-400">
          If {speaker.name.split(" ")[0]} wins, your <span className="font-semibold text-neutral-900 dark:text-white">${amountUsd}</span> stake returns roughly{" "}
          <span className="font-bold text-emerald-600 dark:text-emerald-300">${projectedReturn}</span>.
        </div>
        <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-600">
          Estimate based on the current pot. Final payout updates as more backers come in.
        </div>
      </div>

      <button
        type="button"
        disabled={isSubmitting}
        onClick={async () => {
          if (!data.stripeTest.enabled) {
            // No Stripe wiring configured — fall back to the demo flow.
            onConfirm(amountUsd);
            return;
          }
          if (isSubmitting) return;
          setIsSubmitting(true);
          try {
            const res = await fetch(`/api/v2/prototypes/debate-stake-checkout`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                debateId: data.id,
                side,
                amountCents: amountUsd * 100,
                motion: data.motion,
                speakerName: speaker.name,
                speakerImageUrl: speaker.stripeImageUrl,
                beneficiaryName: data.beneficiary.name,
                payout: data.payout,
              }),
            });
            const json = await res.json();
            if (!res.ok || !json?.success || !json?.data?.url) {
              throw new Error(json?.message || json?.error || "Could not start checkout");
            }
            // Stripe-hosted checkout — full page redirect.
            window.location.href = json.data.url as string;
          } catch (err) {
            console.error("Stake checkout error:", err);
            toast.error("Couldn't start checkout", {
              description:
                err instanceof Error ? err.message : "Try again, or contact support.",
            });
            setIsSubmitting(false);
          }
        }}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white disabled:opacity-60"
        style={{ background: gradient }}
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Opening checkout…
          </>
        ) : (
          <>
            Lock in ${amountUsd} for {speaker.name.split(" ")[0]}
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
    </div>
  );
}
