import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { useReveal } from "./hooks";
import { LandingTrackedLink } from "./analytics";
import { useStartNominationCta } from "./useStartNominationCta";

/**
 * Closing band. The numbered steps that used to sit under it moved to
 * HowItWorks, directly below the fold, where they answer the question rather
 * than repeat the answer.
 */
export function StepsCta() {
  const [bandRef, bandIn] = useReveal<HTMLDivElement>();
  const { trigger: startNomination, modal: startNominationModal } = useStartNominationCta("steps_cta");

  return (
    <section className={s.section} id="start">
      <div className={s.container}>
        <div ref={bandRef} className={`${s.ctaBand} ${s.reveal} ${bandIn ? s.revealIn : ""}`}>
          {/* Abstract dialogue mark: two voices, one overlap. */}
          <svg
            className={s.ctaBandMark}
            width="40"
            height="28"
            viewBox="0 0 40 28"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="14" cy="14" r="11" stroke="currentColor" strokeWidth="2.4" opacity="0.95" />
            <circle cx="26" cy="14" r="11" stroke="currentColor" strokeWidth="2.4" opacity="0.55" />
          </svg>
          <h2 className={s.ctaBandTitle}>Start a Call for Dialogue</h2>
          <p className={s.ctaBandSub}>
            You decide who&apos;s next.
          </p>
          <div className={s.ctaBandBtnRow}>
            <button type="button" className={s.btnWhite} onClick={startNomination}>
              Start a Call for Dialogue
            </button>
            <LandingTrackedLink
              className={s.btnBandGhost}
              href="/explore"
              trackingAction="explore"
              trackingSurface="steps_cta"
            >
              Explore nominations
            </LandingTrackedLink>
          </div>
        </div>

      </div>
      {startNominationModal}
    </section>
  );
}
