import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { imageUrlOr } from "@/lib/images/renderable";
import s from "@/components/explore-delphi/explore.module.css";
import { ShowMark } from "@/components/explore-delphi/Marks";
import p from "@/app/_shared/styles/podcasters.module.css";

const MIN_QUERY = 2;
const DEBOUNCE_MS = 300;

/** Podcast descriptions are stored as HTML; the row shows one plain line. */
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The show picker that opens the claim flow. Replaces the dark-only
 * PodcastSearchInput this page was its single consumer of, so the field now
 * reads delphi tokens and works in both themes.
 *
 * Artwork goes through imageUrlOr: results are arbitrary podcast CDNs, and a
 * non-https or old proxied value must not reach next/image as it is.
 */
export function PodcastSearchField({
  id,
  className,
  placeholder = "Search for your podcast...",
  onSelect,
}: {
  id?: string;
  className?: string;
  placeholder?: string;
  onSelect: (podcast: Podcast) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Podcast[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const changeQuery = (next: string) => {
    setQuery(next);
    if (next.trim().length < MIN_QUERY) {
      setResults([]);
      setOpen(false);
      setSearching(false);
    } else {
      setSearching(true);
    }
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY) return undefined;

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(trimmed)}&limit=5`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("Search failed");
        const json = await res.json();
        setResults(json?.data?.podcasts ?? []);
        setOpen(true);
        setCursor(-1);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setResults([]);
        setOpen(true);
      } finally {
        setSearching(false);
        abortRef.current = null;
      }
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const choose = (pod: Podcast) => {
    setOpen(false);
    changeQuery("");
    onSelect(pod);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((i) => (i < results.length - 1 ? i + 1 : i));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((i) => (i > 0 ? i - 1 : -1));
    } else if (e.key === "Enter" && cursor >= 0) {
      e.preventDefault();
      choose(results[cursor]);
    }
  };

  const noResults = open && !searching && results.length === 0 && query.trim().length >= MIN_QUERY;

  return (
    <div id={id} ref={boxRef} className={`${p.searchField} ${className ?? ""}`}>
      <div className={p.searchBox}>
        <Search className={p.searchIcon} aria-hidden="true" />
        <input
          type="text"
          className={p.searchInputEl}
          value={query}
          placeholder={placeholder}
          aria-label="Search for your podcast"
          onChange={(e) => changeQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {searching && <span className={p.searchSpinner} aria-hidden="true" />}
      </div>

      {open && results.length > 0 && (
        <div className={p.searchMenu} role="listbox">
          {results.map((pod, i) => (
            <button
              key={pod.id}
              type="button"
              role="option"
              aria-selected={cursor === i}
              className={`${p.searchRow} ${cursor === i ? p.searchRowOn : ""}`}
              onClick={() => choose(pod)}
              onMouseEnter={() => setCursor(i)}
            >
              <span className={p.searchRowArt}>
                <ShowMark
                  name={pod.name || "Podcast"}
                  image={pod.image_url ? imageUrlOr(pod.image_url) : null}
                />
              </span>
              <span className={p.searchRowText}>
                <span className={p.searchRowName}>{pod.name || "Untitled podcast"}</span>
                {pod.description && (
                  <span className={p.searchRowMeta}>{stripHtml(pod.description)}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}

      {noResults && (
        <div className={p.searchMenu}>
          <p className={p.searchEmpty}>No podcasts found for &ldquo;{query.trim()}&rdquo;</p>
        </div>
      )}
    </div>
  );
}

export default PodcastSearchField;
