/**
 * The profile chip's loading placeholder (production's
 * `components/ProfileChipSkeleton`): an 8x8 avatar + chevron, sized like the
 * chip in its `flex items-center gap-2 p-1 pr-3` container. Server markup.
 */
export function ProfileChipSkeleton() {
  return (
    <div className="flex items-center gap-2 p-1 pr-3 rounded-full" aria-hidden="true">
      <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
      <div className="w-4 h-4 rounded bg-gray-200 dark:bg-[#251d3a] animate-pulse" />
    </div>
  );
}
