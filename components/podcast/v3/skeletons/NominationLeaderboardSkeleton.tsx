import { Skeleton } from "@/components/ui/skeleton";

export function NominationLeaderboardSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 rounded-xl border border-gray-100 dark:border-gray-800 p-4"
        >
          <Skeleton className="h-6 w-6 rounded-full shrink-0 bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-10 w-10 rounded-full shrink-0 bg-gray-200 dark:bg-gray-800" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-800" />
            <Skeleton className="h-3 w-20 rounded bg-gray-200 dark:bg-gray-800" />
          </div>
          <Skeleton className="h-8 w-16 rounded-full shrink-0 bg-gray-200 dark:bg-gray-800" />
        </div>
      ))}
    </div>
  );
}
