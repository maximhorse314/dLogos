"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import { GRID_SECTION } from "@/lib/browse/sections";
import { emitSwap } from "../../../islands/SwapRegion";
import { paramPatch } from "../../../lib/urlState";
import { toggleFacet } from "../../../lib/browseLogic";

/**
 * THE GRID'S TOOLBAR CONTROLS: the sort segment and the category menu. The grid's body is a
 * `SwapRegion` (bus `grid`); these sit in the toolbar outside it, so they swap it through
 * `emitSwap` with the URL patch (`?grid_sort=`, `?grid_domain=`) and show the state it lands on
 * (`swap:grid:state`), including one the URL named on hydration. A selected category narrows the
 * page: the rails hide (`data-narrowed` on the browse root). The menu's code loads on intent.
 */

export interface GridUrlState {
  sort: string;
  domain: string;
  all: number;
}

const BUS = GRID_SECTION;
const domainsOf = (state: GridUrlState) => state.domain.split(",").filter(Boolean);

/** The state the grid is showing: the default, then each state its region commits (a URL's on hydration included). */
function useGridState(initial: GridUrlState): GridUrlState {
  const [state, setState] = useState(initial);
  useEffect(() => {
    const onState = (event: Event) => {
      const next = (event as CustomEvent<Partial<GridUrlState>>).detail;
      setState((current) => ({ ...current, ...next, domain: String(next.domain ?? current.domain) }));
    };
    window.addEventListener(`swap:${BUS}:state`, onState);
    return () => window.removeEventListener(`swap:${BUS}:state`, onState);
  }, []);
  return state;
}

function setDomains(next: readonly string[]) {
  const domain = next.join(",");
  emitSwap(BUS, { domain, all: 0 }, paramPatch(GRID_SECTION, { domain: domain || null, all: null }));
}

/** Sort and Clear share the toolbar's right-hand cell, so the search stays centred. */
export function GridSort({ options, defaultSort, label = "Sort" }: { options: ReadonlyArray<readonly [string, string]>; defaultSort: string; label?: string }) {
  const state = useGridState({ sort: defaultSort, domain: "", all: 0 });
  const domains = domainsOf(state);

  useEffect(() => {
    document.querySelector("[data-browse-root]")?.toggleAttribute("data-narrowed", domains.length > 0);
  }, [domains.length]);

  return (
    <div className={s.toolbarEnd}>
      <div className={s.sortSeg} role="group" aria-label={label}>
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={state.sort === key}
            className={state.sort === key ? `${s.sortSegBtn} ${s.sortSegOn}` : s.sortSegBtn}
            onClick={() => emitSwap(BUS, { sort: key }, paramPatch(GRID_SECTION, { sort: key === defaultSort ? null : key }))}
          >
            {text}
          </button>
        ))}
      </div>
      {domains.length > 0 && (
        <button type="button" className={s.clearBtn} onClick={() => setDomains([])}>
          Clear
        </button>
      )}
    </div>
  );
}

const CategoryMenu = dynamic(() => import("./CategoryMenu").then((m) => m.CategoryMenu), { ssr: false });

export interface CategoryOption {
  key: string;
  label: string;
}

/** One pill that opens a multi-select menu; each pick swaps the grid and the menu stays open. */
export function GridCategories({ options }: { options: CategoryOption[] }) {
  const state = useGridState({ sort: "", domain: "", all: 0 });
  const picked = domainsOf(state);
  const [wanted, setWanted] = useState(false);
  const [open, setOpen] = useState(false);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // The menu portals next to the toolbar, into the page root, so it reads the page's tokens.
  const want = () => {
    setWanted(true);
    setContainer(trigger.current?.closest<HTMLElement>("[data-browse-toolbar]")?.parentElement ?? null);
  };
  if (options.length === 0) return null;

  const names = options.filter((o) => picked.includes(o.key));
  const text = names.length === 0 ? "Categories" : names.length === 1 ? names[0].label : `${names.length} categories`;

  return (
    <div className={s.catDrop}>
      <button
        ref={trigger}
        type="button"
        className={picked.length > 0 ? `${s.pill} ${s.pillActive} ${s.catTrigger}` : `${s.pill} ${s.catTrigger}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onPointerEnter={want}
        onFocus={want}
        onClick={() => {
          want();
          setOpen((o) => !o);
        }}
      >
        {text}
        <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {wanted && (
        <CategoryMenu
          open={open}
          onOpenChange={setOpen}
          trigger={trigger}
          container={container}
          options={options.map((o) => ({ ...o, on: picked.includes(o.key) }))}
          onToggle={(key) => setDomains(toggleFacet(picked, key))}
          onClear={() => setDomains([])}
        />
      )}
    </div>
  );
}
