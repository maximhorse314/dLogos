import { useRotator } from "@/prototypes/delphi-landing/components/hooks";
import s from "./vision.module.css";
import { HERO } from "./copy";
import { TEASER_PAIRS } from "./data";
import { Mark } from "./Marks";

/**
 * The nomination cue above the headline: one real open nomination at a time,
 * a gold speaker mark soft-linked to a violet show plate, cycling every few
 * seconds. Brian's ask from the 2026-09-02 review: hit the reader with the
 * shape of a nomination before they scroll, without putting orbs on the fold.
 * Counts are the landing snapshot's and drift from prod.
 */
export function HeroTeaser() {
  const index = useRotator(TEASER_PAIRS.length, 4200);
  const pair = TEASER_PAIRS[index];
  return (
    <div className={s.teaser} aria-live="off">
      <span className={s.teaserLabel}>{HERO.teaserLabel}</span>
      <div key={pair.href} className={s.teaserPair}>
        <Mark mark={{ kind: "speaker", name: pair.speaker, image: pair.speakerImage }} size="44px" alt={pair.speaker} />
        <span className={s.teaserLink} aria-hidden="true">
          <span className={s.teaserDot} />
        </span>
        <Mark mark={{ kind: "show", name: pair.show, image: pair.showImage }} size="44px" alt={pair.show} />
        <span className={s.teaserText}>
          <span className={s.teaserLine}>
            <b>{pair.speaker}</b> on <b>{pair.show}</b>
          </span>
          <span className={s.teaserVotes}>{pair.votes.toLocaleString("en-US")} votes</span>
        </span>
      </div>
    </div>
  );
}
