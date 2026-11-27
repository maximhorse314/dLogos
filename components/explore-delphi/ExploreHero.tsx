import { CyclingWord } from "@/prototypes/delphi-landing/components/CyclingWord";
import s from "./explore.module.css";
import { ArcPattern } from "./ArcPattern";

/**
 * The rotating tail completes "Explore the episodes …", Ankit's four
 * phrases, cycling with the landing's grain dissolve. The h1 carries one
 * stable aria-label so a screen reader hears a sentence, not a heading that
 * keeps changing.
 */
const TAIL_PHRASES = [
  "fans are rallying behind",
  "the world wants",
  "that need to happen",
  "people are excited about",
];

export function ExploreHero() {
  return (
    <section className={s.hero}>
      <ArcPattern className={s.heroArcs} size={430} />
      <div className={`${s.container} ${s.heroInner}`}>
        <h1
          className={s.heroTitle}
          aria-label="Explore the episodes fans are rallying behind."
        >
          <span aria-hidden="true">
            Explore the episodes
            <span className={s.heroTail}>
              <CyclingWord words={TAIL_PHRASES} />
            </span>
          </span>
        </h1>
      </div>
    </section>
  );
}
