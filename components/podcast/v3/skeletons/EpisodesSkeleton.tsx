import { Skeleton } from "@/components/ui/skeleton";

export function EpisodesSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden"
        >
          <Skeleton className="h-32 w-full bg-gray-200 dark:bg-gray-800" />
          <div className="p-4 space-y-2">
            <Skeleton className="h-4 w-3/4 rounded bg-gray-200 dark:bg-gray-800" />
            <Skeleton className="h-3 w-1/2 rounded bg-gray-200 dark:bg-gray-800" />
            <div className="flex gap-3 pt-1">
              <Skeleton className="h-3 w-20 rounded bg-gray-200 dark:bg-gray-800" />
              <Skeleton className="h-3 w-16 rounded bg-gray-200 dark:bg-gray-800" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
