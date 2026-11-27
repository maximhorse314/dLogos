import { cn } from "@/utils/utils";
import styles from "./catalysts.module.css";

/**
 * Server copy of `components/ui/molecules/ExpandableText.tsx` (plain-text,
 * 3-line mode): same clamp, same fading inline "read more", same appended
 * "show less", toggled by a hidden checkbox instead of state. Its classes live
 * in `catalysts.module.css` (it renders once per catalyst card); the fade
 * reads the card's literal `group` class for its hover background.
 *
 * The original shows "read more" only after measuring that the paragraph
 * actually overflows. Without JS that becomes a length estimate per
 * breakpoint (`overflowAt`): the catalyst card's paragraph is ~48 chars/line
 * on a phone (text-xs), ~40 at sm (two columns, text-sm) and ~33 at md
 * (three columns), so three lines hold roughly 150 / 120 / 100 characters.
 * Near the boundary the control can show on a paragraph that just fits (it
 * then expands to the same text) or hide on one that just overflows.
 */
export function ExpandableText({
  id,
  text,
  autoPeriod = true,
  textClassName = "",
  overflowAt = { base: 150, sm: 120, md: 100 },
}: {
  /** Unique on the page — the checkbox's id. */
  id: string;
  text: string;
  autoPeriod?: boolean;
  textClassName?: string;
  overflowAt?: { base: number; sm: number; md: number };
}) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const display = autoPeriod && !".!?…".includes(trimmed.slice(-1)) ? trimmed + "." : trimmed;
  const len = display.length;

  return (
    <div className="relative">
      <input id={id} type="checkbox" className={cn(styles.toggle, "sr-only")} aria-label="Read more" />
      <p className={cn(textClassName, styles.text)}>
        {display}
        <span className={styles.showLess}>
          {" "}
          <label htmlFor={id} className={cn(styles.link, textClassName)}>
            show less
          </label>
        </span>
      </p>
      <label
        htmlFor={id}
        className={cn(
          styles.readMore,
          styles.link,
          textClassName,
          len > overflowAt.base ? "inline-block" : "hidden",
          len > overflowAt.sm ? "sm:inline-block" : "sm:hidden",
          len > overflowAt.md ? "md:inline-block" : "md:hidden",
        )}
      >
        read more
      </label>
    </div>
  );
}
