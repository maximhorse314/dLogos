import { X } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { CLAIM_COPY } from "@/lib/podcasters/data";
import { cn } from "@/utils/utils";
import { dialog } from "./primitives/delegated";

/**
 * "Is this your podcast?" band — server copy of `components/podcast/v3/V3ClaimBanner.tsx`.
 * "Claim this page" opens the one claim modal (`ClaimModal`, mounted as
 * `podcast_page`) through the page's dialog host. Dismissal is in-memory in the
 * original; here it's a checkbox the band hides on, so it needs no JS either.
 */
export function ClaimBanner() {
  return (
    <div className="group/claim">
      <input id="claim-banner-dismiss" type="checkbox" className="sr-only" aria-label="Dismiss" />
      <div className="border-b border-dld-rule/10 bg-white dark:bg-[#0e0b16] group-has-[#claim-banner-dismiss:checked]/claim:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:gap-4 sm:px-6 lg:px-8">
          <div className="min-w-0 flex-1">
            <p className="font-author text-[15px] font-medium leading-tight text-dld-text">Is this your podcast?</p>
            <p className="mt-0.5 hidden text-[14px] leading-snug text-dld-textMute sm:block">{CLAIM_COPY.why}</p>
          </div>
          <button
            type="button"
            {...dialog("claim")}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "h-[42px] flex-shrink-0 rounded-xl px-[18px] text-[15px] font-medium")}
          >
            <div className="relative z-10 flex items-center justify-center gap-2">Claim this page</div>
          </button>
          <label
            htmlFor="claim-banner-dismiss"
            aria-label="Dismiss"
            className="flex h-8 w-8 flex-shrink-0 cursor-pointer items-center justify-center rounded-lg text-dld-textMute transition-colors hover:bg-dld-btn2 hover:text-dld-text"
          >
            <X size={16} aria-hidden="true" />
          </label>
        </div>
      </div>
    </div>
  );
}
