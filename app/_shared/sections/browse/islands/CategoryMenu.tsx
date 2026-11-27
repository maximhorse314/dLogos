"use client";

import type { RefObject } from "react";
import { Check } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/utils/utils";
import s from "@/app/_shared/styles/explore.module.css";

/**
 * The category filter's menu (`components/browse-delphi/CategoryDropdown.tsx`), loaded the first
 * time the pill is hovered, focused or pressed (`GridCategories`), anchored to that pill.
 */
export function CategoryMenu({
  open,
  onOpenChange,
  trigger,
  container,
  options,
  onToggle,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  /** Where the menu portals: the toolbar's parent (the page root, so it reads the page's tokens). */
  container: HTMLElement | null;
  options: { key: string; label: string; on: boolean }[];
  onToggle: (key: string) => void;
  onClear: () => void;
}) {
  const none = options.every((o) => !o.on);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={trigger as RefObject<HTMLButtonElement>} />
      <PopoverContent
        container={container}
        align="start"
        sideOffset={6}
        role="listbox"
        aria-label="Categories"
        aria-multiselectable="true"
        onInteractOutside={(event) => {
          if (trigger.current?.contains(event.target as Node)) event.preventDefault();
        }}
        className={cn(s.catMenu, "w-auto min-w-0 rounded-none border-0 bg-transparent p-0 text-inherit shadow-none")}
      >
        <button type="button" role="option" aria-selected={none} className={s.catOption} onClick={onClear}>
          <span>All categories</span>
          {none ? <Check size={14} aria-hidden="true" /> : null}
        </button>
        {options.map((o) => (
          <button key={o.key} type="button" role="option" aria-selected={o.on} className={s.catOption} onClick={() => onToggle(o.key)}>
            <span>{o.label}</span>
            {o.on ? <Check size={14} aria-hidden="true" /> : null}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
