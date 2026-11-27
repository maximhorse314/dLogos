import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { Art } from "./Art";
import { artThumb, img } from "./hooks";
import { initialsOf } from "./logic";
import type { Show, Speaker } from "./data";

/**
 * The pairing, shrunk to a header mark. It rides every step after the stage
 * so the fan never loses sight of what they are filling in for.
 *
 * The marks keep the app's own two borders: gold ring for a person, violet
 * plate for a show.
 */
export function PairChip({
  speaker,
  show,
  dark = false,
  big = false,
}: {
  speaker: Speaker;
  show: Show;
  dark?: boolean;
  /** Full scale, for a surface where the pairing IS the subject. */
  big?: boolean;
}) {
  return (
    <div
      className={[dark ? s.sharePreviewMarks : s.pairChip, big ? s.pairChipBig : ""]
        .filter(Boolean)
        .join(" ")}
    >
      <span className={s.pairChipMarks}>
        <span className={s.chipPerson}>
          <span className={s.chipInner}>
            <Art
              src={speaker.imageUrl ? img(speaker.imageUrl) : ""}
              alt=""
              name={initialsOf(speaker.name)}
            />
          </span>
        </span>
        {/* The house pair grammar, person » show. The stage puts it between
            the two big marks, so every later surface carrying the pair has
            to wear it too or the mark stops reading as one object. */}
        <span className={s.chipArrow} aria-hidden="true">
          <BlinkerArrow size="sm" tone="gold" />
        </span>
        <span className={s.chipShow}>
          <span className={s.chipInner}>
            <Art
              src={show.imageUrl ? artThumb(show.imageUrl, big ? 440 : 200) : ""}
              alt=""
              name={initialsOf(show.name)}
            />
          </span>
        </span>
      </span>
      {dark ? null : (
        <span className={s.chipText}>
          {speaker.name} <span className={s.chipTextMuted}>on</span> {show.name}
        </span>
      )}
    </div>
  );
}
