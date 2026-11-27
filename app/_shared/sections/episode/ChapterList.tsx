import type { EpisodeChapter } from "@/services/episodes";
import { formatMs } from "@/lib/episodes/time";
import { cn } from "@/utils/utils";
import { seek } from "./primitives";

/**
 * An episode's chapters: each a timestamp that seeks the page's player (`data-seek`)
 * and its title. `list` is the episode page's section; `compact` is tighter, for a
 * part of another page (its scrolling is the caller's: `BreakdownGlance`).
 */
export function ChapterList({ chapters, layout = "list" }: { chapters: EpisodeChapter[]; layout?: "list" | "compact" }) {
  const compact = layout === "compact";
  return (
    <ol className={compact ? "space-y-0.5" : "space-y-1"}>
      {chapters.map((chapter, idx) => (
        <li
          key={idx}
          className={cn(
            "group flex items-center gap-3 rounded-lg transition-colors hover:bg-gray-50 dark:hover:bg-dld-white/[0.03]",
            compact ? "px-1 py-1.5" : "px-1 py-2",
          )}
        >
          <button
            type="button"
            {...seek(chapter.start_ms / 1000)}
            className="flex-shrink-0 rounded border border-dld-violet/30 px-1.5 py-0.5 font-mono text-xs text-dld-violet transition-colors hover:bg-dld-violet/10"
            aria-label={`Skip to ${formatMs(chapter.start_ms)}`}
          >
            {formatMs(chapter.start_ms)}
          </button>
          <span className={cn("leading-snug text-gray-800 dark:text-gray-200", compact ? "text-[13px]" : "text-sm")}>{chapter.title}</span>
        </li>
      ))}
    </ol>
  );
}
