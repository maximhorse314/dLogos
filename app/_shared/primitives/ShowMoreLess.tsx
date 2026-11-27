import { cn } from "@/utils/utils";
import { PILL_BUTTON_CLASS } from "./SectionShell";

/** One pager control: the `swap(...)` attributes, an optional no-JS `href` (renders an `<a>`),
 *  or `htmlFor` instead — a `<label>` toggling a CSS checkbox (a clip expanding in place before
 *  the first page swap) — plus an optional label (defaults to "Show more" / "Show less") and
 *  classes (when it shows, for a slot holding more than one control). */
export interface PagerControl {
  attrs?: Record<string, string>;
  href?: string;
  htmlFor?: string;
  label?: React.ReactNode;
  className?: string;
}

type Slot = PagerControl | PagerControl[] | null | undefined;
const list = (slot: Slot) => (slot ? (Array.isArray(slot) ? slot : [slot]) : []);

/**
 * THE paging footer of every App Router section that pages (Voices, Catalysts, Supporters,
 * Shape, Updates, Episodes, Leaderboard, Board, Fan activity): "Show less" and "Show more"
 * side by side as the canonical pill (`PILL_BUTTON_CLASS`), less on the left. Pass only the
 * controls that apply; nothing renders when neither does. Inside a `SwapRegion` the row dims
 * while a page loads (the region's `data-loading`), which is the one loading cue. A fade over
 * the list above stays the section's own, optional choice.
 */
export function ShowMoreLess({ less, more, className }: { less?: Slot; more?: Slot; className?: string }) {
  const lessControls = list(less);
  const moreControls = list(more);
  if (lessControls.length + moreControls.length === 0) return null;
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-3 transition-opacity group-data-[loading=more]/swap:pointer-events-none group-data-[loading=more]/swap:opacity-60",
        className,
      )}
    >
      {lessControls.map((c, i) => (
        <Control key={`less-${i}`} control={c} fallback="Show less" />
      ))}
      {moreControls.map((c, i) => (
        <Control key={`more-${i}`} control={c} fallback="Show more" />
      ))}
    </div>
  );
}

function Control({ control, fallback }: { control: PagerControl; fallback: string }) {
  const label = control.label ?? fallback;
  const className = cn(PILL_BUTTON_CLASS, control.className);
  if (control.htmlFor) {
    return (
      <label htmlFor={control.htmlFor} {...control.attrs} className={cn(className, "cursor-pointer select-none")}>
        {label}
      </label>
    );
  }
  return control.href ? (
    <a href={control.href} {...control.attrs} className={className}>
      {label}
    </a>
  ) : (
    <button type="button" {...control.attrs} className={className}>
      {label}
    </button>
  );
}
