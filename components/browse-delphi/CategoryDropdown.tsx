import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/utils";
import s from "@/components/explore-delphi/explore.module.css";
import type { BrowsePillOption } from "./types";

/**
 * The browse toolbars' category filter, collapsed from a row of pills into one
 * pill that opens a menu. Same data and same multi-select behaviour the pills
 * had: each option toggles, "All categories" clears, and the menu stays open
 * so several can be picked in one go.
 *
 * The menu is portalled next to the toolbar rather than inside it: the toolbar
 * carries a backdrop-filter, which makes it the containing block for the
 * popper's fixed positioning and would drop the menu in the wrong place. The
 * toolbar's parent is the page's `.root`, so the menu still reads its tokens.
 */
export function CategoryDropdown({
  options,
  selected,
  onToggle,
  onClear,
}: {
  options: BrowsePillOption[];
  selected: readonly string[];
  onToggle: (key: string) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortalContainer(wrap.current?.closest<HTMLElement>("[data-delphi-toolbar]")?.parentElement ?? null);
  }, []);

  const picked = options.filter((o) => selected.includes(o.key));
  const label =
    picked.length === 0 ? "Categories" : picked.length === 1 ? picked[0].label : `${picked.length} categories`;

  return (
    <div className={s.catDrop} ref={wrap}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={picked.length > 0 ? `${s.pill} ${s.pillActive} ${s.catTrigger}` : `${s.pill} ${s.catTrigger}`}
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            {label}
            <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </PopoverTrigger>

        <PopoverContent
          container={portalContainer}
          align="start"
          sideOffset={6}
          role="listbox"
          aria-label="Categories"
          aria-multiselectable="true"
          className={cn(
            s.catMenu,
            "w-auto min-w-0 rounded-none border-0 bg-transparent p-0 text-inherit shadow-none"
          )}
        >
          <button
            type="button"
            role="option"
            aria-selected={picked.length === 0}
            className={s.catOption}
            onClick={onClear}
          >
            <span>All categories</span>
            {picked.length === 0 ? <Check size={14} aria-hidden="true" /> : null}
          </button>
          {options.map((o) => {
            const on = selected.includes(o.key);
            return (
              <button
                key={o.key}
                type="button"
                role="option"
                aria-selected={on}
                className={s.catOption}
                onClick={() => onToggle(o.key)}
              >
                <span>{o.label}</span>
                {on ? <Check size={14} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </PopoverContent>
      </Popover>
    </div>
  );
}
