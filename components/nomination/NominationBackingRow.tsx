"use client";

import { HandHeart, Info, Zap } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  NOMINATION_PLEDGE_TOOLTIP,
  NOMINATION_RAIL_COPY as COPY,
} from "@/components/nomination/nominationPledgeCopy";
import {
  BACKING_FILL_BOOST,
  BACKING_FILL_PLEDGE,
} from "@/components/nomination/backingButtonFill";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

/**
 * THE BACKING ROW: Pledge on the left, Boost on the right.
 *
 * ONE COMPONENT FOR BOTH CARDS, and that is the point rather than a convenience. The sign
 * form and the voted card are the same object in two states, so a backing row built twice
 * would be two rows that drift: one gold, one nearly gold; one whose tooltip states the
 * charge condition, one whose tooltip states a paraphrase of it. `NominationSignForm` and
 * `NominationSignedCard` both mount this, so there is one gold, one tooltip, one gate.
 *
 * WHY THE TWO CONTROLS ARE COLOURED APART. They are not variants of one act. A pledge saves
 * a card and is charged only if the episode is confirmed; a boost buys promotion for the
 * nomination. Gold and sky is the prototype's own separation of those two facts, and each
 * tooltip states what its own act does, so the colour is a cue rather than the explanation.
 *
 * THE EXPLAINER OPENS FROM THE (i), NOT FROM THE BUTTON. Each control carries an info ring,
 * and that ring alone is the tooltip's trigger (see `InfoRing`). Hovering the button body
 * shows nothing: these are money controls, and a card that opens over the whole target reads
 * as a description of the click a fan is one movement away from making.
 *
 * THE GLEAM IS THE HOUSE ONE (v3.2, j401's single-source rule). `.gradient-btn` in
 * `styles/global.css` is the same hover band production's primary button uses, and BOTH
 * controls now carry it unmodified: Pledge's `.gradient-btn-gold` retune left with the gold
 * gradient it was tuned for. The money action stays still until the fan interacts with it,
 * and `.nom-cta` lets the reduced-motion block reach exactly these controls.
 *
 * NO CONTROL HERE SILENTLY DOES NOTHING. A missing handler means the control is not
 * rendered at all, and every rendered control acts (t123 retired the vote-gated boost
 * state along with the vote gate itself).
 */

export interface NominationBackingRowProps {
  /**
   * Opens the pledge takeover. UNDEFINED MEANS ABSENT: the caller gates on the show's
   * `pledge_enabled` and on `useNominateFlowCutover`, and with either off there is no
   * takeover to open, so offering the control would be the button-lies defect P5-R4 names.
   */
  onPledge?: () => void;
  /**
   * Opens the boost takeover (t123). Undefined when the show is not taking boosts, which is
   * a fact about the show rather than about this viewer, so the control is absent rather than
   * explained. No vote gate: the takeover writes the vote itself, so the control acts for
   * every viewer.
   */
  onBoost?: () => void;
  /** The hairline + "OR" that separates voting from backing. The sign card wants it. */
  withDivider?: boolean;
  className?: string;
}

/**
 * THE (i) IS THE TOOLTIP, AND ONLY THE (i).
 *
 * Hovering the button body must show nothing: the button is a money control, and a hover
 * card that opens over the whole target reads as an explanation of the click the fan is
 * about to make. So the Radix trigger wraps this icon alone — hover, focus and press on the
 * ring open the tooltip; the rest of the button is silent.
 *
 * IT IS A SPAN, NOT A BUTTON, on purpose: this renders INSIDE the backing button, and a
 * nested `<button>` is invalid HTML that the SSR parser unnests, so the markup the server
 * sends would not be the markup the client builds. `role="button"` + `tabIndex={0}` keeps it
 * reachable by keyboard (and Radix opens on focus), without the parse hazard.
 *
 * NOTHING HERE MAY REACH THE PARENT'S HANDLER. Pointer-down and click stop propagating, so
 * reading the explanation — with a mouse, a tap, or the keyboard — never opens the pledge or
 * boost flow. Space/Enter are swallowed too: the tooltip is already open on focus, so the
 * key press has nothing left to do but scroll the page or activate the control behind it.
 */
function InfoRing({ label, tooltip }: { label: string; tooltip: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          aria-label={label}
          data-backing-info="true"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          className={[
            "absolute right-2 z-10 inline-flex h-6 w-6 cursor-help items-center justify-center",
            "rounded-full opacity-[0.55] transition-opacity duration-150",
            "hover:opacity-100 group-hover:opacity-[0.9] group-focus-visible:opacity-[0.9]",
            "focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current",
          ].join(" ")}
        >
          <Info aria-hidden="true" className="h-4 w-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[210px] text-left">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

export function NominationBackingRow({
  onPledge,
  onBoost,
  withDivider = false,
  className = "",
}: NominationBackingRowProps) {
  /*
   * The pledging UI gate (`lib/pledging/pledgingUi`), read HERE as well as by the caller.
   * The caller's `pledgeCtaReady` already folds it in, but this row is the one component
   * both cards mount, so owning the answer here is what guarantees the button and its (i)
   * cannot come back through a caller that forgets. With it off the row lays out as a
   * single full-width Boost (the grid already switches to one column).
   */
  const pledgingUi = usePledgingUiEnabled();
  const showPledge = pledgingUi && Boolean(onPledge);
  // Rendered when the show takes boosts, for every viewer.
  const showBoost = Boolean(onBoost);

  // Nothing to back with, so no row and no divider. A divider over an empty row is a rule
  // pointing at nothing.
  if (!showPledge && !showBoost) return null;

  return (
    <TooltipProvider delayDuration={150}>
      <div className={className}>
        {withDivider && (
          <div className="my-3 flex items-center gap-3">
            <div className="h-px flex-1 bg-gray-200 dark:bg-dld-white/10" />
            <span className="text-xs text-gray-400">OR</span>
            <div className="h-px flex-1 bg-gray-200 dark:bg-dld-white/10" />
          </div>
        )}

        <div className={`grid gap-2.5 ${showPledge && showBoost ? "grid-cols-2" : "grid-cols-1"}`}>
          {showPledge && (
            <button
              type="button"
              onClick={onPledge}
              data-backing-action="pledge"
              aria-label={COPY.pledgeLabel}
              className={[
                // The house gleam, and nothing on top of it. `gradient-btn-gold` retuned that
                // band for a button whose fill WAS a gold gradient; the fill is a solid tint
                // now (user testing, 2026-08-26), so the retune is a second gold treatment on
                // a control that no longer has a first one. Pledge and Boost are structural
                // twins here: same classes, different colour family and icon.
                "nom-cta gradient-btn",
                "group relative flex h-10 w-full items-center justify-center gap-2",
                "rounded-[10px]",
                // Colour from the shared source, so this control and the pledge card's
                // CTA cannot drift into two different golds.
                BACKING_FILL_PLEDGE,
                "font-author text-[14px] font-semibold",
                // Colours, not a filter: the hover is a deeper tint now rather than a
                // brightness pass over a gradient. Same transition Boost carries.
                "transition-colors duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-gold3 focus-visible:ring-offset-1",
              ].join(" ")}
            >
              <span className="relative z-10 flex items-center gap-2">
                <HandHeart aria-hidden="true" className="h-4 w-4" />
                {COPY.pledgeLabel}
              </span>
              <InfoRing label={COPY.pledgeInfoLabel} tooltip={NOMINATION_PLEDGE_TOOLTIP} />
            </button>
          )}

          {showBoost && (
            <button
              type="button"
              onClick={onBoost}
              data-backing-action="boost"
              aria-label={COPY.boostLabel}
              className={[
                "nom-cta gradient-btn",
                "group relative flex h-10 w-full items-center justify-center gap-2",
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
              <InfoRing label={COPY.boostInfoLabel} tooltip={COPY.boostTooltip} />
            </button>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}
