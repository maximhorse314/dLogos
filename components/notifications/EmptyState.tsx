import dynamic from "next/dynamic";

const ReactLottiePlayer = dynamic(() => import("@/components/Player"), {
  ssr: false,
});

export function EmptyState() {
  return (
    <div className="flex flex-col items-center text-center py-16">
      <ReactLottiePlayer
        autoplay
        loop
        src="/lotties/EmptyNotifications.json"
        style={{ height: 200, width: 200 }}
      />
      <p className="mt-2 text-sm text-muted-foreground max-w-sm">
        No notifications yet. Vote on a nomination to get started.
      </p>
    </div>
  );
}

export default EmptyState;
