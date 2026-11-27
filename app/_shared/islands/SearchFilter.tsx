"use client";

import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from "react";
import { Search, X } from "lucide-react";

/**
 * A working search toggle over server-rendered rows — the canonical's
 * `showSearch` / `searchQuery` (e.g. `NominationSupportersSection`), without a
 * client copy of the row data: it filters the rows already in the DOM
 * (`rowSelector`, e.g. `[data-search-row]`) by their text content, the same
 * substring match the canonical runs over its loaded list. A row carrying
 * `data-search-text` is matched on that instead — the fields the canonical
 * searches (the guest leaderboard's name + handle), not everything it shows.
 *
 * One provider wraps everything (the toggle button, the input row and the
 * rows) so open/query state survives a tab swap (`SwapRegion` only replaces
 * its own children, not this wrapper) — a `MutationObserver` re-applies the
 * current query whenever a swap brings in new rows.
 */

interface SearchCtx {
  open: boolean;
  query: string;
  toggle: () => void;
  setOpen: (v: boolean) => void;
  setQuery: (v: string) => void;
}

const Ctx = createContext<SearchCtx | null>(null);

export function SearchFilterRoot({
  rowSelector,
  className,
  children,
}: {
  /** Selector for one row's root, relative to this wrapper (e.g. `[data-search-row]`). */
  rowSelector: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const apply = () => {
    const el = ref.current;
    if (!el) return;
    const q = query.trim().toLowerCase();
    el.querySelectorAll<HTMLElement>(rowSelector).forEach((row) => {
      const text = row.dataset.searchText ?? row.textContent ?? "";
      row.style.display = !q || text.toLowerCase().includes(q) ? "" : "none";
    });
  };

  useEffect(apply, [query, rowSelector]);

  // Re-apply the current query after a tab/page swap brings in a fresh set of rows.
  const reapply = useEffectEvent(apply);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new MutationObserver(() => reapply());
    observer.observe(el, { childList: true, subtree: true });
    return () => observer.disconnect();
     
  }, [rowSelector]);

  return (
    <Ctx.Provider value={{ open, query, toggle: () => setOpen((o) => !o), setOpen, setQuery }}>
      <div ref={ref} className={className}>
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function SearchToggleButton({ className, label = "Search" }: { className?: string; label?: string }) {
  const ctx = useContext(Ctx);
  if (!ctx) return null;
  return (
    <button
      type="button"
      onClick={ctx.toggle}
      aria-label={ctx.open ? "Close search" : label}
      aria-expanded={ctx.open}
      className={className}
    >
      {ctx.open ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
    </button>
  );
}

export function SearchInputRow({
  placeholder,
  className = "mb-8",
  inputClassName,
}: {
  placeholder: string;
  className?: string;
  inputClassName?: string;
}) {
  const ctx = useContext(Ctx);
  if (!ctx?.open) return null;
  return (
    <div className={className}>
      <input
        type="text"
        autoFocus
        placeholder={placeholder}
        value={ctx.query}
        onChange={(e) => ctx.setQuery(e.target.value)}
        className={
          inputClassName ??
          "flex h-12 w-full max-w-md rounded-xl border border-input bg-transparent px-4 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        }
      />
    </div>
  );
}

/**
 * The guest leaderboard's search (`V3NominationLeaderboard`): an input that
 * expands to the left of its toggle; closing it (the button or Escape) also
 * clears the query. Styling is the canonical's, byte for byte.
 */
export function SearchInline({ placeholder }: { placeholder: string }) {
  const ctx = useContext(Ctx);
  const inputRef = useRef<HTMLInputElement>(null);
  const open = ctx?.open ?? false;
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  if (!ctx) return null;
  const close = () => {
    ctx.setQuery("");
    ctx.setOpen(false);
  };
  return (
    <div className="flex items-center">
      <div className={`overflow-hidden transition-all duration-200 ease-out ${open ? "w-44 opacity-100" : "w-0 opacity-0"}`}>
        <div className="relative mr-1.5">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 dark:text-gray-500 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={ctx.query}
            onChange={(e) => ctx.setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
            placeholder={placeholder}
            tabIndex={open ? undefined : -1}
            className="w-full pl-8 pr-3 py-1.5 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => (open ? close() : ctx.setOpen(true))}
        className={`flex-shrink-0 p-2 rounded-lg border transition-colors ${
          open || ctx.query
            ? "bg-dld-violet/10 text-dld-violet border-dld-violet/30"
            : "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
        }`}
        title={open ? "Close search" : "Search"}
        aria-label={open ? "Close search" : "Search"}
      >
        {open ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
      </button>
    </div>
  );
}

/**
 * An always-open search field (the speaker profile board's "Search podcasts…",
 * `KOLProfileView`): the icon inside the input, no toggle. The page passes the
 * canonical's classes for its box and input.
 */
export function SearchField({
  placeholder,
  className,
  inputClassName,
}: {
  placeholder: string;
  className?: string;
  inputClassName?: string;
}) {
  const ctx = useContext(Ctx);
  if (!ctx) return null;
  return (
    <div className={className}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
      <input
        type="text"
        value={ctx.query}
        onChange={(e) => ctx.setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") ctx.setQuery("");
        }}
        placeholder={placeholder}
        className={inputClassName}
      />
    </div>
  );
}
