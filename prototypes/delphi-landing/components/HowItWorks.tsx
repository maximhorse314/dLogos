/**
 * The mechanism in three moves, in delphi's numbered-step grammar. No counts
 * here on purpose: every other section carries real numbers, and this one has
 * to stay true on the day the data changes.
 */
import { motion, useReducedMotion } from "framer-motion";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { useReveal } from "./hooks";
import { HOW_IT_WORKS_STEPS, type GlyphKind } from "./howItWorksSteps";

// The steps live in a pure module so Server Components can import them; re-exported
// here for the existing callers (the fan dashboard's EmptyState).
export { HOW_IT_WORKS_STEPS } from "./howItWorksSteps";

/**
 * One illustration per step, supplied as artwork rather than drawn here (the
 * previous glyphs were inline marks built out of the page's own vocabulary).
 * Decorative: the step's number, title and body carry the meaning, so the
 * image is aria-hidden and its alt is empty.
 *
 * NOTE these are 1536x1024 PNGs (they were .svg files wrapping the same PNG as
 * a base64 data URI, ~2.5MB apiece); the App Router landing shows them through
 * next/image.
 */
function StepGlyph({ kind, index }: { kind: GlyphKind; index: number }) {
  const reduceMotion = useReducedMotion();
  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- legacy prototype (never imported by app/); the landing shows this artwork through next/image
    <img src={`/images/how-it-works/${kind}.png`} alt="" loading="lazy" decoding="async" />
  );

  // A still image is the honest answer to reduced motion, and returning the
  // plain element rather than a zero-duration animation means there is no
  // state in which the artwork is transparent (g109).
  if (reduceMotion) {
    return (
      <span className={s.stepGraphic} aria-hidden="true">
        {image}
      </span>
    );
  }

  return (
    <motion.span
      className={s.stepGraphic}
      aria-hidden="true"
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      // once: the row is a statement, not something to replay every time it
      // passes. amount 0.35 so the third card triggers on the same scroll as
      // the first, rather than waiting to be fully on screen.
      viewport={{ once: true, amount: 0.35 }}
      transition={{ duration: 0.55, delay: index * 0.2, ease: [0.2, 0, 0, 1] }}
    >
      {image}
    </motion.span>
  );
}

export function HowItWorks() {
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  const [stepsRef, stepsIn] = useReveal<HTMLDivElement>();

  return (
    <section className={s.section} id="how-it-works">
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          <span className={s.eyebrow}>How it works</span>
          <h2 className={s.sectionHead}>From Campaigns to Conversations.</h2>
        </div>

        <div ref={stepsRef} className={s.stepsRow}>
          {HOW_IT_WORKS_STEPS.map((step, i) => (
            <div
              key={step.number}
              className={`${s.stepCard} ${s.reveal} ${stepsIn ? s.revealIn : ""}`}
              style={{ transitionDelay: `${i * 0.12}s` }}
            >
              <StepGlyph kind={step.glyph} index={i} />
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
