import { Check } from "lucide-react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { Bone, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import s from "./nominate.module.css";
import { artThumb, img } from "@/lib/landing/imageUrls";
import { initialsOf } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";
import { Art } from "./Art";
import { ImagePulse } from "./pulses";

/**
 * `prototypes/nominate/components/PairChip.tsx`, server-rendered. Same markup
 * and classes; `Art` is the next/image one.
 */
export function PairChip({ speaker, show, big = false }: { speaker: Speaker; show: Show; big?: boolean }) {
  return (
    <div className={big ? `${s.pairChip} ${s.pairChipBig}` : s.pairChip}>
      <span className={s.pairChipMarks}>
        <span className={s.chipPerson}>
          <span className={s.chipInner}>
            <Art
              src={speaker.imageUrl ? img(speaker.imageUrl) : ""}
              name={initialsOf(speaker.name)}
              size={big ? 96 : 48}
              high
            />
          </span>
        </span>
        <span className={s.chipArrow} aria-hidden="true">
          <BlinkerArrow size="sm" tone="gold" />
        </span>
        <span className={s.chipShow}>
          <span className={s.chipInner}>
            <Art
              src={show.imageUrl ? artThumb(show.imageUrl, big ? 440 : 200) : ""}
              name={initialsOf(show.name)}
              size={big ? 96 : 48}
              high
            />
          </span>
        </span>
      </span>
      <span className={s.chipText}>
        {speaker.name} <span className={s.chipTextMuted}>on</span> {show.name}
      </span>
    </div>
  );
}

/** The chip in a card step's frame before the pair is known: the same chip, its faces and its line pulsing. */
export function PairChipPulse({ big = false }: { big?: boolean }) {
  return (
    <div className={big ? `${s.pairChip} ${s.pairChipBig}` : s.pairChip} aria-busy="true" aria-label="Loading the pair">
      <span className={s.pairChipMarks}>
        <span className={s.chipPerson}>
          <span className={s.chipInner}>
            <ImagePulse />
          </span>
        </span>
        <span className={s.chipArrow} aria-hidden="true">
          <BlinkerArrow size="sm" tone="gold" />
        </span>
        <span className={s.chipShow}>
          <span className={s.chipInner}>
            <ImagePulse />
          </span>
        </span>
      </span>
      <span className={s.chipText}>
        <TextBone text="Demis Hassabis on Lex Fridman Podcast" />
      </span>
    </div>
  );
}

/** "Vote recorded", beside the chip: only where this fan's vote is on record (Done). */
export function ChipVotedCheck() {
  return (
    <span className={s.chipVotedCheck} role="img" aria-label="Vote recorded">
      <Check size={13} strokeWidth={2.6} aria-hidden="true" />
    </span>
  );
}

/** The check's box while the vote it states is not known yet. */
export function ChipVotedCheckPulse() {
  return <Bone className="h-[22px] w-[22px] flex-none rounded-full" />;
}
