"use client";

import dynamic from "next/dynamic";

/** The Lottie player, split out and client-only (as `components/Player`). */
const LottiePlayer = dynamic(() => import("@lottiefiles/react-lottie-player").then((m) => m.Player), {
  ssr: false,
});

/** Copy of `components/notifications/EmptyState.tsx`. */
export function EmptyState() {
  return (
    <div className="flex flex-col items-center text-center py-16">
      {/* The player's box is reserved: it loads after the inbox paints. */}
      <div className="h-[200px] w-[200px]">
        <LottiePlayer autoplay loop src="/lotties/EmptyNotifications.json" style={{ height: 200, width: 200 }} />
      </div>
      <p className="mt-2 text-sm text-muted-foreground max-w-sm">
        No notifications yet. Vote on a nomination to get started.
      </p>
    </div>
  );
}
