import { cn } from "@/utils/utils";

/**
 * CSS-only stand-in for the Radix `Tooltip` (`components/ui/tooltip.tsx`):
 * same bubble classes, shown on hover and keyboard focus, no JS. Wrap the
 * trigger:
 *
 *   <HoverTip label="Boost" side="bottom"><button …/></HoverTip>
 */
export function HoverTip({
  label,
  side = "top",
  className,
  bubbleClassName,
  children,
}: {
  label: React.ReactNode;
  side?: "top" | "bottom";
  className?: string;
  bubbleClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("relative inline-flex group/tip", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute left-1/2 -translate-x-1/2 z-[120] w-max max-w-xs whitespace-normal break-words rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground",
          "opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
          side === "top" ? "bottom-full mb-1" : "top-full mt-1",
          bubbleClassName,
        )}
      >
        {label}
      </span>
    </span>
  );
}
