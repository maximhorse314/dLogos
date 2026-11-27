import s from "./faq.module.css";
import { Faq } from "./Faq";

/**
 * The FAQ block: one heading over the `FAQ_ITEMS` accordion. Rendered by the
 * landing (`#faq`, the signed-out nav's FAQ target) and by `/faq`, so the two
 * can never carry different questions. Its stylesheet reads the host's tokens
 * (`faq.module.css`).
 *
 * `/faq` passes `as="h1"` (the block is that page's title) and `reveal={false}`,
 * which paints the heading already revealed: only the landing mounts
 * `LandingEffects`, the island that adds the class named in `data-reveal` on scroll.
 */
export function FaqSection({ as: Heading = "h2", reveal = true }: { as?: "h1" | "h2"; reveal?: boolean }) {
  const intro = reveal
    ? { className: s.sectionIntro, "data-reveal": s.sectionIntroIn }
    : { className: `${s.sectionIntro} ${s.sectionIntroIn}` };
  return (
    <section className={s.section} id="faq">
      <div className={s.container}>
        <div {...intro}>
          <Heading className={s.sectionHead}>Frequently Asked Questions</Heading>
        </div>
        <Faq />
      </div>
    </section>
  );
}
