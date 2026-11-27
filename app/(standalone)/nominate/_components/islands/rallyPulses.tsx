import { Bone, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { PENDING } from "../pulses";
import s from "../nominate.module.css";

/*
 * RALLY'S PULSES (hook-free, so the lazy parts' server render and their `loading` both draw them):
 * each in the part's own place and size, until the step's data is there.
 */

/** The share card's box (the carousel's 1200 × 630 frame, `ShareImageCarousel`'s BOX), pulsing. */
export function RallyDeckPulse() {
  return (
    <div className="w-full" aria-hidden="true" data-share-card-state="pending">
      <div
        className="relative w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-dld-white/10 dark:bg-white/[0.02]"
        style={{ aspectRatio: "1200 / 630" }}
      >
        <Bone className="absolute inset-0 rounded-none" />
      </div>
    </div>
  );
}

/**
 * The amount choice's line (`RallyAmountChoice`, `.cardOption`), held only for a visitor the hint
 * says is signed in: it comes with their own data (the money in the URL is theirs only then).
 */
export function RallyAmountChoicePulse() {
  return (
    <div className="hidden [html[data-auth=in]_&]:block" aria-hidden="true">
      <div className={s.cardOption}>
        <Bone className="h-[15px] w-[15px] flex-none rounded-[3px]" />
        <span className={s.cardOptionLabel}>
          <TextBone text="Include pledge amount" />
        </span>
      </div>
    </div>
  );
}

/** "Tag key catalysts": the row's head and three pills, in the row's own classes (`CatalystTagRow`). */
export function RallyCatalystsPulse() {
  return (
    <div className={s.catalystTagGroup} aria-hidden="true">
      <div className={s.catalystTagTop}>
        <div className={s.catalystTagHead}>
          <span className={s.catalystTagLabel}>
            <TextBone text="Tag key catalysts" />
          </span>
          <p className={s.catalystTagHint}>
            <TextBone text="One catalyst sharing can exponentially increase visibility!" />
          </p>
        </div>
      </div>
      <div className={s.catalystTagPills}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`${s.catalystPill} ${s.catalystPillGhost}`} />
        ))}
      </div>
    </div>
  );
}

/** The platform buttons' row (copy, message, X, Instagram, WhatsApp, Facebook), pending. */
export function RallyPlatformsPulse() {
  return (
    <div className={s.platformRow} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`${s.platformBtn} ${PENDING}`} />
      ))}
    </div>
  );
}
