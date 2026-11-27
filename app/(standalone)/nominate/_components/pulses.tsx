import { cn } from "@/utils/utils";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import s from "./nominate.module.css";

/*
 * THE FRAME'S PULSES: what a card step's static frame shows in a data hole, or on a control, until
 * the step's data is there, each in the element's own place and size (docs/routes/nominate.md,
 * "Card steps: a static frame"). Hook-free, so server holes and client controls both use them.
 *
 * - text: `TextBone` (`app/_shared/primitives/SectionSkeleton`) inside the real text element,
 *   with the longest realistic text for its width;
 * - an image: `ImagePulse` inside the image's own wrapper (its size, radius and ring);
 * - a control that needs the data (the primary button, an input, a link whose href follows the
 *   URL): rendered for real with `pendingProps(ready, className)`: disabled and pulsing until ready.
 */

/** An image's box pulsing: the sheen `Art` shows while a photo decodes, so the pulse, the decode
 *  and the photo follow each other in one box. Goes inside the image's positioned wrapper (`.chipInner`,
 *  `.deckPersonInner`, ...), which keeps the size, radius and ring. */
export function ImagePulse() {
  return <span className={s.artSkeleton} aria-hidden="true" />;
}

/** The pulse class for a frame control waiting for its data. */
export const PENDING = cn(s.pending, "animate-pulse");

/**
 * Props for a control rendered in the frame before its data: disabled, busy and pulsing while
 * `ready` is false (`<button {...pendingProps(ready, s.btnPrimary)}>`, also on an `<input>` or a
 * `<textarea>`). A label that names data takes a `TextBone` instead of its text while pending.
 */
export function pendingProps(ready: boolean, className?: string) {
  return ready
    ? { className }
    : { className: cn(className, PENDING), disabled: true, "aria-busy": true as const };
}

/** The picker's voter line while the made pair's live part is on its way (the page's hole, or
 *  `loadPickerPair` after a pick): the line's own box, pulsing. */
export function PayoffPulse() {
  return (
    <div className={s.payoff} aria-busy="true" aria-label="Checking this pair">
      <span className={s.voterBadge}>
        <TextBone text="You'd be voter #1,234" />
      </span>
    </div>
  );
}
