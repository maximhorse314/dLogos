"use client";

import { use, type MouseEvent, type ReactElement } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useChromeGates } from "./gates";
import type { LazyDropdownProps } from "./LazyDropdown";

const REACT_LAZY = Symbol.for("react.lazy");

/**
 * One row. The rows are server elements, and a production payload can hand one
 * over as a LAZY node (its chunk behind `react.lazy`) rather than a plain
 * element. `DropdownMenuItem asChild` is Radix's Slot, and Slot 1.2.3 renders
 * nothing for a child that is not a plain element: the Admin menu opened empty
 * on dlogos.xyz (2026-10-08). Unwrapped here the way Radix's Slot 1.2.4 does.
 */
function MenuRow({ node }: { node: ReactElement }) {
  const lazy = node as unknown as { $$typeof?: symbol; _payload?: PromiseLike<ReactElement> };
  const element =
    lazy.$$typeof === REACT_LAZY && typeof lazy._payload?.then === "function" ? use(lazy._payload) : node;
  return <DropdownMenuItem asChild>{element}</DropdownMenuItem>;
}

export interface DropdownMenuImplProps extends LazyDropdownProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** `LazyDropdown`'s real menu — the production `components/ui/dropdown-menu`. */
export function DropdownMenuImpl({
  trigger,
  triggerClassName,
  triggerLabel,
  align,
  contentClassName,
  header,
  itemsClassName,
  items,
  open,
  onOpenChange,
}: DropdownMenuImplProps) {
  const gates = useChromeGates();

  const rows = items
    .filter((entry) => !entry.gate || gates[entry.gate])
    .map((entry, i) =>
      "separator" in entry ? <DropdownMenuSeparator key={i} /> : <MenuRow key={i} node={entry.node} />,
    );

  // A link in the header (View profile) isn't a menu item, so Radix won't
  // close on it; production closes it by hand.
  const closeOnHeaderLink = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a")) onOpenChange(false);
  };

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={triggerClassName} aria-label={triggerLabel}>
          {trigger}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className={contentClassName}>
        {header && (
          <div onClick={closeOnHeaderLink}>{header}</div>
        )}
        {itemsClassName ? <div className={itemsClassName}>{rows}</div> : rows}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
