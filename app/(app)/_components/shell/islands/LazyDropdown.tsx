"use client";

import { useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import type { ChromeGateKey } from "./gates";
import type { DropdownMenuImplProps } from "./DropdownMenuImpl";

/** One menu row: a server-rendered element (link or `SignOutButton`) that the
 *  implementation wraps in `DropdownMenuItem asChild`, or a separator. */
export type LazyDropdownEntry =
  | { node: ReactElement; gate?: ChromeGateKey }
  | { separator: true; gate?: ChromeGateKey };

export interface LazyDropdownProps {
  /** The trigger's contents and classes (server-rendered). */
  trigger: ReactNode;
  triggerClassName: string;
  triggerLabel?: string;
  align: "start" | "end";
  contentClassName: string;
  /** Non-item content above the rows (the profile menu's name block). */
  header?: ReactNode;
  /** Wraps the rows (the profile menu's `p-2`). */
  itemsClassName?: string;
  items: LazyDropdownEntry[];
}

const loadImpl = () => import("./DropdownMenuImpl").then((m) => m.DropdownMenuImpl);

/**
 * A Radix `DropdownMenu` whose code arrives on first use. Until then the
 * trigger is a plain server-styled `<button>`; hovering or focusing it starts
 * the chunk download, clicking it opens the real menu as soon as it lands.
 * The rows themselves are server children.
 *
 * A manual `import()` rather than `next/dynamic`: `dynamic`'s loading slot
 * can't take props, so the trigger would blink out while the chunk loads.
 */
export function LazyDropdown(props: LazyDropdownProps) {
  const [Impl, setImpl] = useState<ComponentType<DropdownMenuImplProps> | null>(null);
  const [open, setOpen] = useState(false);

  if (Impl) return <Impl {...props} open={open} onOpenChange={setOpen} />;

  const warm = () => {
    void loadImpl();
  };
  return (
    <button
      type="button"
      className={props.triggerClassName}
      aria-label={props.triggerLabel}
      aria-haspopup="menu"
      aria-expanded={false}
      onPointerEnter={warm}
      onFocus={warm}
      onClick={() => {
        setOpen(true);
        void loadImpl().then((C) => setImpl(() => C));
      }}
    >
      {props.trigger}
    </button>
  );
}
