"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/utils/utils";

/**
 * A scrolling column for server-rendered content (the chapter list): the shadcn
 * `ScrollArea` with a thin thumb. The children are server markup passed through, so
 * they are in the HTML before this hydrates.
 */
export function ChapterScroll({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <ScrollArea className={cn("min-h-0", className)} scrollbarClassName="w-1.5">
      {children}
    </ScrollArea>
  );
}
