export function AuthSlotSkeleton() {
  // Width 140px, height 36px — matches the wider of the two real states
  // (the gold "Get Started" button) so swap to either real state is
  // a content swap, not a layout shift.
  return (
    <div
      className="rounded-lg bg-gray-200 dark:bg-[#251d3a] animate-pulse"
      style={{ width: 140, height: 36 }}
      aria-hidden="true"
    />
  );
}
