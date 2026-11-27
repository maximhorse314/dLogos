export function ProfileChipSkeleton() {
  // Matches dimensions of TopNavbar's profile chip: 8x8 avatar + chevron,
  // sitting inside a `flex items-center gap-2 p-1 pr-3` container.
  return (
    <div className="flex items-center gap-2 p-1 pr-3 rounded-full" aria-hidden="true">
      <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
      <div className="w-4 h-4 rounded bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
    </div>
  );
}
