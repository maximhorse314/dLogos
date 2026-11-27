import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { HandHeart, Info, Zap } from "lucide-react";
import { NOMINATION_PLEDGE_TOOLTIP, NOMINATION_RAIL_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import { BACKING_FILL_BOOST, BACKING_FILL_PLEDGE } from "@/lib/nomination/backingButtonFill";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { BackingInfoTrigger } from "./BackingInfoTrigger";

/**
 * Server copy of `components/nomination/NominationBackingRow.tsx`: Pledge (gold)
 * and Boost (sky) are `next/link`s straight into the nominate flow (prefetched —
 * see `page.tsx`'s doc comment on why the flow needs `prefetch` explicitly).
 * `pledge`/`boost` are the page's `pledgeReady`/`boostReady` — the canonical
 * "undefined handler = no control".
 *
 * The (i) ring is the tooltip's only trigger, as canonical. It sits BESIDE the
 * button, over its right edge, not inside it: both buttons wear `gradient-btn`,
 * which clips its children (`overflow: hidden`) for the gleam, and a bubble inside
 * one was cut to a strip along its top (2026-10-07). As a sibling its click cannot
 * reach the `Link`; `BackingInfoTrigger` still stops it, belt and braces. The bubble
 * is anchored to its BUTTON's edge, not the ring: `HoverTip`'s wrapper is `static contents`
 * so the button's `group relative` div is the containing block. Pledge (left column)
 * grows rightward over Boost, Boost grows leftward over Pledge, so neither crosses
 * the rail's edge, where `RailScroller`'s overflow clipped a ring-anchored bubble
 * (2026-10-12). It resets the button's font.
 */

const RING_CLASS = [
  "inline-flex h-6 w-6 cursor-help items-center justify-center",
  "rounded-full opacity-[0.55] transition-opacity duration-150",
  "hover:opacity-100 group-hover:opacity-[0.9] group-focus-within:opacity-[0.9]",
  "focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current",
].join(" ");

function InfoRing({
  label,
  tooltip,
  align,
}: {
  label: string;
  tooltip: React.ReactNode;
  align: "left" | "right";
}) {
  return (
    <HoverTip
      label={tooltip}
      side="top"
      className="static contents"
      bubbleClassName={[
        align === "left" ? "left-0" : "left-auto right-0",
        "translate-x-0 max-w-[210px] text-left font-sans font-normal",
      ].join(" ")}
    >
      <BackingInfoTrigger
        label={label}
        className={`absolute right-2 top-1/2 z-10 -translate-y-1/2 ${RING_CLASS}`}
      >
        <Info aria-hidden="true" className="h-4 w-4" />
      </BackingInfoTrigger>
    </HoverTip>
  );
}

export function BackingRow({
  pledge,
  boost,
  pledgeHref,
  boostHref,
  className = "",
}: {
  pledge: boolean;
  boost: boolean;
  pledgeHref: string;
  boostHref: string;
  className?: string;
}) {
  if (!pledge && !boost) return null;

  return (
    <div className={className}>

      <div className={`grid gap-2.5 ${pledge && boost ? "grid-cols-2" : "grid-cols-1"}`}>
        {pledge && (
          <div className="group relative">
          <SiteLink
            href={pledgeHref}
            data-backing-action="pledge"
            aria-label={COPY.pledgeLabel}
            className={[
              "nom-cta gradient-btn",
              "relative flex h-10 w-full items-center justify-center gap-2",
              "rounded-[10px]",
              BACKING_FILL_PLEDGE,
              "font-author text-[14px] font-semibold",
              "transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-gold3 focus-visible:ring-offset-1",
            ].join(" ")}
          >
            <span className="relative z-10 flex items-center gap-2">
              <HandHeart aria-hidden="true" className="h-4 w-4" />
              {COPY.pledgeLabel}
            </span>
          </SiteLink>
          <InfoRing label={COPY.pledgeInfoLabel} tooltip={NOMINATION_PLEDGE_TOOLTIP} align="left" />
          </div>
        )}

        {boost && (
          <div className="group relative">
          <SiteLink
            href={boostHref}
            data-backing-action="boost"
            aria-label={COPY.boostLabel}
            className={[
              "nom-cta gradient-btn",
              "relative flex h-10 w-full items-center justify-center gap-2",
              "rounded-[10px] font-author text-[14px] font-semibold",
              BACKING_FILL_BOOST,
              "transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1",
            ].join(" ")}
          >
            <span className="relative z-10 flex items-center gap-2">
              <Zap aria-hidden="true" className="h-4 w-4" fill="currentColor" />
              {COPY.boostLabel}
            </span>
          </SiteLink>
          <InfoRing label={COPY.boostInfoLabel} tooltip={COPY.boostTooltip} align={pledge ? "right" : "left"} />
          </div>
        )}
      </div>
    </div>
  );
}
