"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/utils";
import { CATEGORY_OPTIONS } from "@/lib/nominate/liveData";
import s from "../nominate.module.css";

/**
 * The category filter pill — `SelectRail`'s `CategoryPill`, with the same fix for
 * the menu clipping (fc6f04e73): positioned by Radix's Popper through the shared
 * `Popover`, so it flips/shifts to stay inside the viewport and caps its own
 * height to the room there is, scrolling inside past that (it used to run off the
 * right edge on a phone and off the bottom of a short viewport). It portals to the
 * nearest themed root (`data-nominate-root`: the hero section, or the flow's
 * `.root`) — inside it for the CSS variables the menu reads, but a sibling of the
 * rail head, which is its own stacking context.
 */
export function CategoryPopover({
  selected,
  onSelect,
  onOpenChange,
  initialOpen = false,
}: {
  selected: string | null;
  onSelect: (next: string | null) => void;
  onOpenChange?: (open: boolean) => void;
  /** Opened by the click that loaded it. */
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const current = CATEGORY_OPTIONS.find((o) => o.id === selected) ?? null;
  const wrap = useRef<HTMLDivElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  // The themed root exists only in the DOM: found after mount.
  useEffect(() => {
    setPortalContainer(wrap.current?.closest<HTMLElement>("[data-nominate-root]") ?? null);
  }, []);

  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  return (
    <div className={s.catWrap} ref={wrap}>
      <Popover open={open} onOpenChange={change}>
        <PopoverTrigger asChild>
          <button type="button" className={current ? `${s.tabBtn} ${s.tabBtnOn}` : s.tabBtn} aria-haspopup="listbox" aria-expanded={open}>
            {current ? current.label : "Categories"}
            <ChevronDown size={13} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </PopoverTrigger>

        <PopoverContent
          container={portalContainer}
          align="start"
          sideOffset={6}
          role="listbox"
          aria-label="Categories"
          className={cn(s.catMenu, "w-auto min-w-0 rounded-none border-0 bg-transparent p-0 text-inherit shadow-none")}
        >
          <button
            type="button"
            role="option"
            aria-selected={selected === null}
            className={s.catOption}
            onClick={() => {
              onSelect(null);
              change(false);
            }}
          >
            <span>All categories</span>
            {selected === null ? <Check size={14} aria-hidden="true" /> : null}
          </button>
          {CATEGORY_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={selected === o.id}
              className={s.catOption}
              onClick={() => {
                onSelect(selected === o.id ? null : o.id);
                change(false);
              }}
            >
              <span>{o.label}</span>
              {selected === o.id ? <Check size={14} aria-hidden="true" /> : null}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </div>
  );
}
