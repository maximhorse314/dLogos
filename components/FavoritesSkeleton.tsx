interface FavoritesSkeletonProps {
  expanded: boolean;
}

export function FavoritesSkeleton({ expanded }: FavoritesSkeletonProps) {
  if (!expanded) {
    // Collapsed view: 5 round 32x32 placeholder squares stacked vertically.
    return (
      <div className="space-y-0.5" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center justify-center px-2 py-2">
            <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  // Expanded view: 5 placeholder rows, each = 48x48 avatar + two stacked text bars.
  return (
    <div className="space-y-1" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 p-2">
          <div className="w-12 h-12 rounded-lg bg-gray-200 dark:bg-[#251d3a] animate-pulse flex-shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="h-3 w-3/4 rounded bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
            <div className="h-2 w-1/2 rounded bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}
