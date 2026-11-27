import { Skeleton } from "@/components/ui/skeleton";

const TEXT_WIDTHS  = ["w-full", "w-5/6", "w-4/5", "w-11/12", "w-3/4"] as const;
const META_WIDTHS  = ["w-16",   "w-20",  "w-14",  "w-24",    "w-20"  ] as const;

/** Single skeleton row — matches TopicRow anatomy exactly.
 *  Exported so V3TopicsQuestions can render inline skeletons while
 *  a "Show more" server fetch is in flight. */
export function TopicRowSkeleton({ index = 0 }: { index?: number }) {
  const textW = TEXT_WIDTHS[index % TEXT_WIDTHS.length];
  const metaW = META_WIDTHS[index % META_WIDTHS.length];
  const twoLines = index % 3 === 1;

  return (
    <div className="relative flex gap-3 p-4 rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-100 dark:border-dld-white/[0.06]">
      {/* Share icon */}
      <Skeleton className="absolute top-3 right-3 h-5 w-5 rounded" />

      {/* Upvote button */}
      <div className="flex flex-col items-center gap-1 px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-dld-white/[0.03] border border-gray-100 dark:border-dld-white/[0.06] flex-shrink-0 self-start w-10">
        <Skeleton className="h-4 w-4 rounded" />
        <Skeleton className="h-3 w-5 rounded" />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 pr-6 space-y-2">
        <div className="flex items-start gap-2">
          <Skeleton className="h-4 w-4 rounded flex-shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className={`h-4 ${textW} rounded`} />
            {twoLines && <Skeleton className="h-4 w-2/3 rounded" />}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Skeleton className="h-3 w-24 rounded" />
          <Skeleton className={`h-3 ${metaW} rounded`} />
          <Skeleton className="h-3 w-10 rounded" />
          <Skeleton className="h-4 w-12 rounded-sm" />
        </div>
      </div>
    </div>
  );
}

function FilterTabsSkeleton() {
  const widths = ["w-10", "w-16", "w-20", "w-18", "w-24"] as const;
  return (
    <div className="flex gap-0.5 bg-gray-50 dark:bg-dld-white/[0.03] rounded-lg p-1 border border-gray-100 dark:border-dld-white/[0.06]">
      {widths.map((w, i) => (
        <Skeleton key={i} className={`h-7 ${w} rounded-md`} />
      ))}
    </div>
  );
}

function SortPillsSkeleton() {
  return (
    <div className="flex gap-1 bg-gray-50 dark:bg-dld-white/[0.03] rounded-lg p-1 border border-gray-100 dark:border-dld-white/[0.06] w-fit">
      {["w-10", "w-18", "w-10"].map((w, i) => (
        <Skeleton key={i} className={`h-7 ${w} rounded-md`} />
      ))}
    </div>
  );
}

/** Full-section skeleton shown on the first load before any topics arrive. */
export function TopicListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="animate-pulse">
      {/* Section header */}
      <div className="mb-5 sm:mb-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            <Skeleton className="h-5 w-5 rounded mt-2 flex-shrink-0" />
            <div className="space-y-2 min-w-0">
              <Skeleton className="h-9 sm:h-10 w-64 rounded" />
              <Skeleton className="h-4 w-80 rounded" />
            </div>
          </div>
          <Skeleton className="hidden sm:block h-9 w-44 rounded-lg flex-shrink-0" />
        </div>
        <Skeleton className="mt-4 ml-[30px] h-9 w-36 rounded-lg sm:hidden" />
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-3">
        <FilterTabsSkeleton />
        <Skeleton className="h-9 flex-1 rounded-lg" />
      </div>
      <div className="mb-4">
        <SortPillsSkeleton />
      </div>

      {/* Topic rows */}
      <div className="space-y-2">
        {Array.from({ length: count }).map((_, i) => (
          <TopicRowSkeleton key={i} index={i} />
        ))}
      </div>

      {/* Show-more button placeholder */}
      <div className="flex justify-center mt-4">
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>

      {/* AI accordion placeholder */}
      <div className="mt-6 rounded-xl border border-amber-200/50 dark:border-amber-500/15 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-amber-50/50 dark:bg-amber-500/[0.04]">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-4 rounded" />
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-5 w-6 rounded-full" />
            <Skeleton className="h-3 w-40 rounded hidden sm:block" />
          </div>
          <Skeleton className="h-4 w-4 rounded" />
        </div>
      </div>
    </div>
  );
}
