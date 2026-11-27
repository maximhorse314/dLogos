/**
 * KpiEntityFilter
 *
 * A small single-select typeahead for narrowing the KPI table to one podcast
 * or one guest. Same visual language as the Engage picker's search input
 * (rounded-2xl, left search icon, gold focus ring) — see
 * components/engage/TestVotePicker.tsx — scaled down for an admin toolbar.
 */
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/utils/utils";

export interface EntityOption {
  id: string;
  label: string;
  imageUrl?: string | null;
}

interface KpiEntityFilterProps {
  placeholder: string;
  selected: EntityOption | null;
  onSelect: (option: EntityOption | null) => void;
  /** Debounced search — return up to ~8 candidates. */
  search: (query: string) => Promise<EntityOption[]>;
}

export function KpiEntityFilter({ placeholder, selected, onSelect, search }: KpiEntityFilterProps) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<EntityOption[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (debounced.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    search(debounced)
      .then((r) => {
        if (!cancelled) setResults(r);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, search]);

  // Close on outside click.
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  if (selected) {
    return (
      <button
        type="button"
        onClick={() => {
          onSelect(null);
          setQuery("");
        }}
        className="inline-flex items-center gap-1.5 h-9 pl-3 pr-2 rounded-full border border-dld-gold2/50 bg-dld-gold2/15 text-sm font-medium text-gray-900 dark:text-white"
      >
        <span className="truncate max-w-[160px]">{selected.label}</span>
        <X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative w-[220px]">
      <div className="relative group">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-3.5 h-3.5 text-gray-500 dark:text-gray-400 pointer-events-none transition-colors group-focus-within:text-dld-gold2" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          className="w-full h-9 pl-8 pr-3 rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.04] text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 text-sm focus-visible:outline-none focus-visible:border-dld-gold2/60 focus-visible:ring-2 focus-visible:ring-dld-gold2/30 transition-colors duration-150"
        />
      </div>

      {isOpen && debounced.length >= 2 && (
        <div className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141414] shadow-lg">
          {isLoading ? (
            <p className="px-3 py-2.5 text-xs text-muted-foreground">Searching…</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-muted-foreground">No matches.</p>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onSelect(r);
                  setIsOpen(false);
                  setQuery("");
                }}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 text-left text-sm",
                  "hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
                )}
              >
                <span className="truncate">{r.label}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
