import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { RotateCcw, X } from "lucide-react";
import s from "./nominate.module.css";
import { STEP_LABELS, railStepFor, type Step } from "@/lib/nominate/logic";
import { PLEDGE_TAKEOVER_LINES } from "@/lib/nominate/pledgeLogic";
import { onExitClick } from "./islands/flowExit";

/**
 * The flow's top bar and progress rail — `NominateFlow`'s header, as the page
 * mount renders it (wordmark, rail, Reset). Drawn by the layout's `FlowRail` from
 * the URL: a navigable pip is a `<Link>` to that step's URL instead of a `go(id)`
 * button, so moving through the rail is plain navigation with a history entry.
 */
export function TopBar({
  rail,
  step,
  reachedIndex,
  entryRailIndex,
  stepHref,
  resetHref,
  closeHref,
}: {
  rail: Step[];
  step: Step;
  /** Furthest rail index the fan can return to. */
  reachedIndex: number;
  /** A locked entry cannot walk back past where it opened. */
  entryRailIndex: number;
  stepHref: (step: Step) => string;
  /** Null for a locked entry: Start over re-picks the pair, which it cannot do. */
  resetHref: string | null;
  /**
   * Where Close returns to (`?back=`). Present when a caller opened the flow;
   * the bar then takes the modal mount's shape — no wordmark (the caller's
   * chrome is where the fan came from) and a fixed close button — so the route
   * reads the way the modal did.
   */
  closeHref: string | null;
}) {
  const railIndex = step === "done" ? rail.length : rail.indexOf(railStepFor(step, rail));
  return (
    <>
      <p className={s.pledgeLive} role="status" aria-live="polite">
        {/* Done sits past the rail (every pip complete); it is announced as the last step. */}
        {PLEDGE_TAKEOVER_LINES.stepAnnouncement(Math.min(Math.max(railIndex, 0) + 1, rail.length), rail.length, STEP_LABELS[railStepFor(step, rail)])}
      </p>

      {closeHref ? (
        // A document load to the caller, or back through history when the caller needs no update (`flowExit.ts`).
        <a
          href={closeHref}
          onClick={(e) => onExitClick(e, closeHref)}
          aria-label="Close"
          className="fixed right-4 top-4 z-[101] grid h-10 w-10 place-items-center rounded-full bg-white/90 text-gray-900 shadow-lg transition hover:bg-white"
        >
          <X size={18} aria-hidden="true" />
        </a>
      ) : null}

      <header className={closeHref ? `${s.topBar} ${s.topBarModal}` : s.topBar} {...skeletonTarget("nominate-topbar")}>
        {closeHref ? (
          <span aria-hidden="true" />
        ) : (
          <span className={s.wordmark}>
            dLogos<span className={s.wordmarkDot}>.</span>
          </span>
        )}

        {rail.length > 1 ? (
          <nav className={s.progressRail} aria-label="Progress">
            {rail.map((id, i) => {
              const state = i < railIndex ? s.progressStepDone : i === railIndex ? s.progressStepOn : "";
              const navigable = i >= entryRailIndex && i <= reachedIndex && i !== railIndex;
              const body = (
                <>
                  <span className={s.progressPip} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{STEP_LABELS[id]}</span>
                </>
              );
              return (
                <span key={id} style={{ display: "contents" }}>
                  {i > 0 ? <span className={s.progressDash} aria-hidden="true" /> : null}
                  {navigable ? (
                    <SiteLink
                      href={stepHref(id)}
                      scroll={false}
                      className={`${s.progressStep} ${s.progressStepLink} ${state}`}
                      aria-label={`Go to ${STEP_LABELS[id]}`}
                    >
                      {body}
                    </SiteLink>
                  ) : (
                    <span className={`${s.progressStep} ${state}`} aria-current={i === railIndex ? "step" : undefined}>
                      {body}
                    </span>
                  )}
                </span>
              );
            })}
          </nav>
        ) : (
          <span aria-hidden="true" />
        )}

        {resetHref ? (
          <SiteLink href={resetHref} className={`${s.btnGhost} ${s.resetBtn}`} aria-label="Reset">
            <RotateCcw size={15} aria-hidden="true" />
            {/* Hidden below 520px (nominate.module.css) so the button stays narrow
                enough for its flank column not to outgrow the rail's. */}
            <span className={s.resetLabel}>Reset</span>
          </SiteLink>
        ) : (
          <span aria-hidden="true" />
        )}
      </header>
    </>
  );
}
