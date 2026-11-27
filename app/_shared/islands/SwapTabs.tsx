"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSwap } from "./SwapRegion";

export interface SwapTabItem {
  value: string;
  label: React.ReactNode;
  /** The state patch this tab selects (merged into the body's current state). */
  state: Record<string, string | number>;
  /** Its URL param patch (`paramPatch`). */
  href?: string;
}

/**
 * A section's tab bar — shadcn `Tabs` (Radix) inside a `SwapRegion`. The tab
 * turns active on press, keyboard arrows work, and the region swaps in that
 * tab's server body (skeleton meanwhile). The tab bar itself is only markup
 * the server already rendered, so its look is set by the classes passed in.
 */
export function SwapTabs({
  items,
  value,
  className,
  listClassName,
  triggerClassName,
  indicatorClassName,
  trailing,
}: {
  items: SwapTabItem[];
  value: string;
  className?: string;
  listClassName?: string;
  triggerClassName?: string;
  /** An element shown under the active trigger (an underline). */
  indicatorClassName?: string;
  /** Rendered after the list, inside the tab bar (a search icon, a sort control). */
  trailing?: React.ReactNode;
}) {
  const swap = useSwap();
  // Controlled, so a swap that fails puts the previous tab back.
  const [active, setActive] = useState(value);
  return (
    <Tabs
      value={active}
      activationMode="manual"
      onValueChange={(next) => {
        const item = items.find((i) => i.value === next);
        if (!item || !swap) return;
        const previous = active;
        setActive(next);
        void swap(item.state, "replace", item.href).then((ok) => {
          if (!ok) setActive(previous);
        });
      }}
      className={className}
    >
      <TabsList className={listClassName}>
        {items.map((item) => (
          <TabsTrigger key={item.value} value={item.value} className={triggerClassName}>
            {item.label}
            {indicatorClassName && <span aria-hidden className={indicatorClassName} />}
          </TabsTrigger>
        ))}
      </TabsList>
      {trailing}
    </Tabs>
  );
}
