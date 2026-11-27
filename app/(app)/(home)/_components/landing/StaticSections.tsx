import Image from "next/image";
import s from "./landing.module.css";
import { HOW_IT_WORKS_STEPS } from "@/lib/landing/howItWorksSteps";
import { tracked } from "@/app/_shared/primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { intro, reveal } from "./reveal";

/**
 * The landing's sections that read no data — `HowItWorks.tsx` and
 * `StepsCta.tsx`, as Server Components. Markup and classes are the Pages
 * components'; the reveal is `LandingEffects`' one observer.
 *
 * Deviation: the step glyphs' own framer-motion entrance (opacity + 14px, staggered)
 * is dropped; each step card still fades in with the section's reveal, which
 * wraps the glyph. framer-motion does not ship for one decorative stagger.
 */

export function HowItWorks() {
  return (
    <section className={s.section} id="how-it-works">
      <div className={s.container}>
        <div {...intro}>
          <span className={s.eyebrow}>How it works</span>
          <h2 className={s.sectionHead}>From Campaigns to Conversations.</h2>
        </div>

        <div className={s.stepsRow}>
          {HOW_IT_WORKS_STEPS.map((step, i) => (
            <div key={step.number} {...reveal(s.stepCard)} style={{ transitionDelay: `${i * 0.12}s` }}>
              <span className={s.stepGraphic} aria-hidden="true">
                {/* 64% of the card (`.stepGraphic img`): at most ~232 px wide on desktop, 64vw stacked. */}
                <Image src={`/images/how-it-works/${step.glyph}.png`} alt="" width={1536} height={1024} sizes="(max-width: 900px) 64vw, 240px" />
              </span>
              <div>
                <span className={s.stepNumber}>{step.number}</span>
                <span className={s.stepTitle}>{step.title}</span>
              </div>
              <p className={s.stepBody}>{step.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Closing band. "Start a Call for Dialogue" enters the App Router nominate flow. */
export function StepsCta({ startHref }: { startHref: string }) {
  return (
    <section className={s.section} id="start">
      <div className={s.container}>
        <div {...reveal(s.ctaBand)}>
          <svg className={s.ctaBandMark} width="40" height="28" viewBox="0 0 40 28" fill="none" aria-hidden="true">
            <circle cx="14" cy="14" r="11" stroke="currentColor" strokeWidth="2.4" opacity="0.95" />
            <circle cx="26" cy="14" r="11" stroke="currentColor" strokeWidth="2.4" opacity="0.55" />
          </svg>
          <h2 className={s.ctaBandTitle}>Start a Call for Dialogue</h2>
          <p className={s.ctaBandSub}>You decide who&apos;s next.</p>
          <div className={s.ctaBandBtnRow}>
            <SiteLink href={startHref} className={s.btnWhite} {...tracked("start_nomination", "steps_cta")}>
              Start a Call for Dialogue
            </SiteLink>
            <SiteLink className={s.btnBandGhost} href="/explore" {...tracked("explore", "steps_cta")}>
              Explore nominations
            </SiteLink>
          </div>
        </div>
      </div>
    </section>
  );
}
