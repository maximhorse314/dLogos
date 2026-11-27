"use client";

import { Check, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSwap } from "./SwapRegion";

export interface SwapSortItem {
  value: string;
  label: React.ReactNode;
  /** The state patch this choice selects (merged into the body's current state). */
  state: Record<string, string | number>;
  href?: string;
}

/**
 * A dropdown sort trigger (the canonical's `DropdownMenu` over `sortBy`) that
 * swaps through the enclosing `SwapRegion`, same mechanism as `SwapTabs`.
 *
 * Two canonical menu styles: the default disables the current choice under a
 * text trigger with a chevron; `menuLabel` gives the guest leaderboard's (a
 * labelled menu, a check on the current choice, an icon-only trigger).
 */
export function SwapSortMenu({
  value,
  items,
  triggerLabel,
  className,
  menuLabel,
  title,
  align = "end",
  contentClassName,
}: {
  value: string;
  items: SwapSortItem[];
  /** The trigger button's visible content (e.g. "Recent" / "Top", or an icon). */
  triggerLabel: React.ReactNode;
  className?: string;
  /** A heading over the items; also switches to check-marking the current one. */
  menuLabel?: string;
  /** The trigger's tooltip / accessible name. */
  title?: string;
  align?: "start" | "end";
  contentClassName?: string;
}) {
  const swap = useSwap();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={title}
          aria-label={title}
          className={
            className ??
            "flex items-center gap-1.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors sm:pb-4"
          }
        >
          {triggerLabel}
          {!menuLabel && <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className={contentClassName}>
        {menuLabel && (
          <>
            <DropdownMenuLabel className="text-xs text-gray-500">{menuLabel}</DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        {items.map((item) => (
          <DropdownMenuItem
            key={item.value}
            disabled={!menuLabel && item.value === value}
            onClick={() => item.value !== value && swap?.(item.state, "replace", item.href)}
            className={menuLabel ? "flex items-center justify-between gap-2 cursor-pointer" : undefined}
          >
            {item.label}
            {menuLabel && item.value === value && <Check className="w-3.5 h-3.5 text-dld-violet" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
