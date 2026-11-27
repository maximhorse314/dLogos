import s from "./vision.module.css";
import { VENN } from "./copy";

/**
 * Four overlapping glow circles in the orb language (pledging blue, petitions
 * gold, crowdfunding coral, podcasting violet) with dLogos at the intersection.
 * Pure CSS: each circle is a radial gradient blended with `screen`, so the
 * overlaps brighten the way the field's ripples do.
 */
export function VennSection() {
  return (
    <div className={s.venn} role="img" aria-label={`${VENN.center}: ${VENN.centerLine}, at the intersection of ${VENN.circles.map((c) => c.name).join(", ")}.`}>
      {VENN.circles.map((c) => (
        <div key={c.key} className={`${s.vennCircle} ${s[`venn_${c.key}`]}`}>
          <div className={s.vennCopy}>
            <span className={s.vennName}>{c.name}</span>
            <span className={s.vennTake}>{c.take}</span>
            <span className={s.vennExamples}>{c.examples}</span>
          </div>
        </div>
      ))}
      <div className={s.vennCenter}>
        <span className={s.vennCenterName}>{VENN.center}</span>
        <span className={s.vennCenterLine}>{VENN.centerLine}</span>
      </div>
    </div>
  );
}
