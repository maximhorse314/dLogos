import { Skeleton } from "@/components/ui/skeleton";

export function ActivityFeedSkeleton() {
  return (
    <div className="flex gap-2 overflow-hidden py-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-2 rounded-full border border-gray-100 dark:border-gray-800 px-3 py-2 shrink-0"
        >
          <Skeleton className="h-6 w-6 rounded-full bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-3 w-24 rounded bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-3 w-10 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
      ))}
    </div>
  );
}
