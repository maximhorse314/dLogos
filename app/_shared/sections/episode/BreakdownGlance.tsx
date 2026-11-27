import { ListTree } from "lucide-react";
import type { EpisodeBreakdown } from "./reads";
import { ChapterList } from "./ChapterList";
import { ClaimsCard, SummaryCard, TakeawaysCard } from "./BreakdownCards";
import { ChapterScroll } from "./islands/ChapterScroll";
import { episodeSectionHref } from "./model";
import { cn } from "@/utils/utils";

/** Chapters that fit without scrolling where the column has no row to fill (mobile, or no cards). */
const FIT_CHAPTERS = 6;

/**
 * An episode's breakdown at a glance, for a page the episode is one part of: its
 * chapters (times seek the page's player) beside cards into the episode page — the
 * summary, the takeaways, the fact check. Server markup; only the chapters' scroll
 * container is an island, and the list inside it is in the HTML.
 *
 * With cards, the chapters and the cards share one row whose height the cards set
 * (from `md` up): the chapters fill it and scroll, fading out at the bottom. Elsewhere
 * a long list scrolls in a fixed height (the scroll area needs a definite one). Without
 * chapters the cards take the row; without cards the chapters stand alone.
 */
export function BreakdownGlance({
  breakdown,
  summary,
  href,
  className,
}: {
  breakdown: EpisodeBreakdown;
  summary: string | null;
  href: string;
  className?: string;
}) {
  const { takeaways, chapters, claims } = breakdown;
  const cards = [
    summary ? <SummaryCard key="summary" href={episodeSectionHref(href, "summary")} summary={summary} /> : null,
    takeaways.length > 0 ? <TakeawaysCard key="takeaways" href={episodeSectionHref(href, "takeaways")} takeaways={takeaways} /> : null,
    claims.length > 0 ? <ClaimsCard key="claims" href={episodeSectionHref(href, "fact-check")} claims={claims} /> : null,
  ].filter(Boolean);
  if (chapters.length === 0 && cards.length === 0) return null;
  if (chapters.length === 0) return <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3", className)}>{cards}</div>;

  return (
    <div className={cn(cards.length > 0 && "grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]", className)}>
      {/* md+: the column's content is out of flow, so the cards alone set the row's height. */}
      <div className="relative md:min-h-48">
        <div className={cn("flex flex-col", chapters.length > FIT_CHAPTERS && "h-72", cards.length > 0 && "md:absolute md:inset-0 md:h-auto")}>
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            <ListTree className="h-3.5 w-3.5" aria-hidden />
            Chapters · {chapters.length}
          </p>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <ChapterScroll className="flex-1">
              <div className="pb-10 pr-3">
                <ChapterList chapters={chapters} layout="compact" />
              </div>
            </ChapterScroll>
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-gray-950 dark:via-gray-950/80" />
          </div>
        </div>
      </div>
      {cards.length > 0 && <div className="flex flex-col gap-3">{cards}</div>}
    </div>
  );
}
