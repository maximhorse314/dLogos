"use client";

import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PLEDGE_TAKEOVER_COPY as COPY } from "@/lib/nominate/pledgeLogic";
import s from "../nominate.module.css";

/*
 * THE PLEDGE STEP'S TWO TOOLTIPS, their own chunk (`pledgeLazy.tsx`, Radix loads on the step's
 * form, not with it). Until it loads, each shows its icon in the button's box (`InfoIcon`).
 */

/**
 * Why the platform fee exists, on the row that charges it (P6 item 15).
 *
 * UNCONTROLLED, and it brings its OWN `TooltipProvider`. Radix throws
 * "Tooltip must be used within TooltipProvider" when one is missing, and that throw takes
 * the whole React tree down rather than degrading — it is what made a shipped admin tab
 * unreachable earlier this cycle. This surface is a bare-layout route with no
 * app-level provider above it, so the provider travels with the trigger instead of being
 * assumed.
 *
 * The trigger is a real `<button type="button">` so the fee's reason is reachable by
 * keyboard: Radix opens on focus as well as hover, and an icon that only answers a mouse
 * is a fact withheld from anyone not using one.
 */
export function FeeTooltip() {
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className={s.pledgeFeeInfo} aria-label={COPY.receiptFeeTooltipLabel} data-testid="pledge-fee-info">
            <Info size={14} aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[17rem] text-[12.5px] leading-relaxed">
          {COPY.receiptFeeTooltip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** The public-name choice explained on demand; the clause is the consent's own (D5). */
export function NameChoiceTooltip({ text }: { text: string }) {
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className={s.pledgeFeeInfo} aria-label={COPY.publicToggleTooltipLabel}>
            <Info size={15} aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[18rem] text-[12.5px] leading-relaxed">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
