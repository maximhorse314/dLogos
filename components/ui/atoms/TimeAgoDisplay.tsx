import { useEffect, useState } from "react";
import { formatRelativeTime } from "@/utils/utils";

/** Renders a relative-time string ("2 min ago", "1h ago") for a raw ISO
 *  timestamp. Server-side and during the first client paint it renders an
 *  empty string, then swaps in the formatted value after mount and refreshes
 *  every minute. `suppressHydrationWarning` covers the brief moment React
 *  diffs the empty server output against the post-mount client text.
 *
 *  Use this anywhere a timestamp is rendered through SSR — `formatRelativeTime`
 *  reads `new Date()`, so server and client paints would otherwise diverge
 *  whenever the minute boundary ticks during hydration.
 *
 *  Pass `skeletonClassName` when the empty->text swap visibly resizes a fixed
 *  layout (e.g. a pill in a marquee) — it reserves the space with a skeleton
 *  block instead of nothing, so the surrounding layout doesn't jump on mount.
 */
export function TimeAgoDisplay({
  timestamp,
  className,
  skeletonClassName,
}: {
  timestamp: string;
  className?: string;
  skeletonClassName?: string;
}) {
  const [timeAgo, setTimeAgo] = useState<string>("");
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    const update = () => setTimeAgo(timestamp ? formatRelativeTime(timestamp) : "");
    update();
    const interval = setInterval(update, 60_000);
    return () => clearInterval(interval);
  }, [timestamp]);

  if (!isMounted && skeletonClassName) {
    return <span className={skeletonClassName} aria-hidden />;
  }

  return (
    <span className={className} suppressHydrationWarning>
      {isMounted ? timeAgo : ""}
    </span>
  );
}
