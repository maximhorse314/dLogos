import { ArrowLeftIcon, ArrowRightIcon } from "@radix-ui/react-icons";
import { cn } from "@/utils/utils";

/**
 * Server stand-ins for `components/ui/carousel.tsx` (Embla) used by the
 * Related, Sponsors and Recent-votes sections: the same root / content / item
 * DOM and class strings, with the Embla viewport's `overflow-hidden` swapped
 * for a native scroll-snap scroller so the slides still move without JS.
 *
 * Slide widths are the canonical `calc(100% / slidesToShow)` per breakpoint,
 * expressed as Tailwind basis + max-width classes by each caller. Snapping is
 * declared on the slide's CHILD (`snap-start`), not the slide: the slide's
 * gutter padding sits left of the scroll origin (the track's negative margin),
 * exactly where Embla parks it, and only the child's edge lines up with it.
 *
 * Arrows and dots carry `data-carousel-step` / `data-carousel-to`; stepping the
 * `[data-carousel-track]` scroller is left to the page's delegated listener.
 * Not reproduced: Embla's `loop` and autoplay.
 */

export function CarouselRoot({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div data-carousel className={cn("relative", className)} role="region" aria-roledescription="carousel">
      {children}
    </div>
  );
}

/** `CarouselContent`: the viewport + the flex track (`-ml-4` default, merged). */
export function CarouselTrack({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div data-carousel-track className="overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar overscroll-x-contain">
      <div className={cn("flex", "-ml-4", className)}>{children}</div>
    </div>
  );
}

/**
 * `CarouselItem` (`pl-4` default, merged). `widthClassName` = flex-basis + max-width per breakpoint.
 * `slideClassName` instead REPLACES the whole utility string with one class (a CSS
 * module rule carrying the base + gutter + widths) — for carousels with many
 * slides, where the repeated string would be sent per slide in HTML and RSC.
 */
export function CarouselSlide({
  className,
  widthClassName,
  slideClassName,
  children,
}: {
  className?: string;
  widthClassName?: string;
  slideClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      className={slideClassName ?? cn("min-w-0 shrink-0 grow-0", "pl-4", className, widthClassName)}
    >
      {children}
    </div>
  );
}

const ARROW_CLASS =
  "w-10 h-10 flex items-center justify-center rounded-full bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm";

/**
 * `CarouselDots` as it paints before Embla measures: the first dot active and
 * `min(slides, maxDots)` dots (one per slide at `slidesToScroll: 1`). Renders
 * nothing for a single page, like the original.
 */
type Breakpoint = "base" | "sm" | "md" | "lg";
const SHOW_AT: Record<Exclude<Breakpoint, "base">, string> = { sm: "sm:block", md: "md:block", lg: "lg:block" };
const HIDE_AT: Record<Exclude<Breakpoint, "base">, string> = { sm: "sm:hidden", md: "md:hidden", lg: "lg:hidden" };

/**
 * Which dots exist at each breakpoint. Embla (no loop, trimmed snaps) has
 * `slides - perView + 1` snap points — one dot each, capped at `maxDots` — and
 * perView changes with the viewport, so the server renders the most dots any
 * breakpoint needs and hides the surplus per breakpoint in CSS.
 */
function dotVisibility(index: number, slideCount: number, maxDots: number, perView: Partial<Record<Breakpoint, number>>) {
  let pv = perView.base ?? 1;
  const countFor = (n: number) => Math.min(maxDots, Math.max(1, slideCount - n + 1));
  let shown = index < countFor(pv);
  const classes: string[] = shown ? [] : ["hidden"];
  for (const bp of ["sm", "md", "lg"] as const) {
    if (perView[bp] == null) continue;
    pv = perView[bp]!;
    const next = index < countFor(pv);
    if (next !== shown) classes.push(next ? SHOW_AT[bp] : HIDE_AT[bp]);
    shown = next;
  }
  return classes.join(" ");
}

export function CarouselDotsStrip({
  slideCount,
  maxDots,
  loop,
  perView,
  className,
  activeClassName,
  inactiveClassName,
}: {
  slideCount: number;
  maxDots: number;
  /** With Embla `loop`, "previous" is enabled from the first slide. */
  loop: boolean;
  /** Slides per view by breakpoint (the carousel's `slidesToShow` + `responsive`):
   *  without loop, the dot count follows it the way Embla's snap list does. */
  perView?: Partial<Record<Breakpoint, number>>;
  className?: string;
  activeClassName?: string;
  inactiveClassName?: string;
}) {
  const count = Math.min(slideCount, maxDots);
  if (count <= 1) return null;
  return (
    <div className={cn("flex items-center justify-center gap-4 mt-6", className)}>
      <button type="button" data-carousel-step="-1" disabled={!loop} className={ARROW_CLASS} aria-label="Previous">
        <ArrowLeftIcon className="w-5 h-5 text-gray-700 dark:text-white" />
      </button>
      <div className="flex items-center gap-2">
        {Array.from({ length: count }).map((_, index) => (
          <button
            type="button"
            key={index}
            data-carousel-to={String(index)}
            className={cn(
              "transition-all duration-300 rounded-full",
              perView && !loop && dotVisibility(index, slideCount, maxDots, perView),
              index === 0
                ? cn("w-3 h-3 bg-purple-500 dark:bg-purple-400", activeClassName)
                : cn("w-2.5 h-2.5 bg-gray-300 dark:bg-white/30 hover:bg-gray-400 dark:hover:bg-white/50", inactiveClassName),
            )}
            aria-label={`Go to slide group ${index + 1}`}
          />
        ))}
      </div>
      <button type="button" data-carousel-step="1" className={ARROW_CLASS} aria-label="Next">
        <ArrowRightIcon className="w-5 h-5 text-gray-700 dark:text-white" />
      </button>
    </div>
  );
}
