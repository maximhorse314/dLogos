"use client";

import * as React from "react";
import Image from "next/image";
import { Search, X as XIcon } from "lucide-react";
import { cn } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import type { FeaturedDraftItem } from "./types";

interface SearchNominationResult {
  id: string;
  title: string;
  href: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url: string | null;
  x_handle: string;
  speaker_name: string;
  speaker_image_url: string | null;
}

interface AdminNominationPickerProps {
  existingKeys: Set<string>; // ${podcast_id}::${x_handle_lower}
  onSelect: (pick: Pick<FeaturedDraftItem, "podcast_id" | "x_handle" | "nominee_display_name" | "nominee_image_url" | "podcast_name" | "podcast_image_url">) => void;
  onClose: () => void;
}

export function AdminNominationPicker({ existingKeys, onSelect, onClose }: AdminNominationPickerProps) {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchNominationResult[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const changeQuery = (next: string) => {
    setQuery(next);
    if (next.trim().length < 2) {
      abortRef.current?.abort();
      abortRef.current = null;
      setResults([]);
      setError(null);
      setLoading(false);
    }
  };

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);

      try {
        const res = await fetch(
          `/api/v2/search/nominations?q=${encodeURIComponent(trimmed)}&limit=6`,
          { signal: ctrl.signal },
        );
        if (!res.ok) throw new Error("Search failed");
        const body = await res.json();
        // Featured drafts are keyed ${podcast_id}::${handle}, so X-less
        // nominations (x_handle null) can't be featured here yet — drop them.
        setResults(
          (body?.data?.nominations ?? []).filter(
            (n: SearchNominationResult) => n.x_handle,
          ),
        );
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError("Search failed, try again");
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(t);
  }, [query]);

  React.useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  function keyFor(r: SearchNominationResult) {
    return `${r.podcast_id}::${r.x_handle.toLowerCase().replace(/^@/, "")}`;
  }

  return (
    <div
      className={cn(
        "absolute z-50 mt-2 w-80 rounded-2xl border border-gray-200 dark:border-dld-white/10",
        "bg-white dark:bg-[#0c0c0c] shadow-xl",
      )}
      role="dialog"
      aria-label="Pick a nomination"
    >
      <div className="flex items-center gap-2 p-3 border-b border-gray-100 dark:border-dld-white/5">
        <Search className="w-4 h-4 text-gray-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          placeholder="Search speakers or podcasts…"
          className="flex-1 bg-transparent outline-none text-sm text-gray-900 dark:text-white placeholder-gray-400"
        />
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-600">
          <XIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="max-h-72 overflow-y-auto">
        {query.trim().length < 2 && (
          <div className="p-4 text-xs text-gray-400">Type at least 2 characters.</div>
        )}
        {loading && <div className="p-4 text-xs text-gray-400">Searching…</div>}
        {error && <div className="p-4 text-xs text-red-500">{error}</div>}
        {!loading && !error && query.trim().length >= 2 && results.length === 0 && (
          <div className="p-4 text-xs text-gray-400">No matches.</div>
        )}
        {results.map((r) => {
          const already = existingKeys.has(keyFor(r));
          const speakerImg = r.speaker_image_url
            ? (imageUrlOr(r.speaker_image_url) ?? "/defaultProfile.jpg")
            : "/defaultProfile.jpg";
          return (
            <button
              key={r.id}
              type="button"
              disabled={already}
              onClick={() =>
                onSelect({
                  podcast_id: r.podcast_id,
                  x_handle: r.x_handle.toLowerCase().replace(/^@/, ""),
                  nominee_display_name: r.speaker_name || r.x_handle,
                  nominee_image_url: r.speaker_image_url,
                  podcast_name: r.podcast_name,
                  podcast_image_url: r.podcast_image_url,
                })
              }
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2 text-left",
                "hover:bg-gray-50 dark:hover:bg-dld-white/5",
                "disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent",
              )}
            >
              <Image
                src={speakerImg}
                alt={r.speaker_name}
                width={32}
                height={32}
                className="w-8 h-8 rounded-full object-cover"
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {r.speaker_name}
                </div>
                <div className="text-[11px] text-gray-400 truncate">
                  on{" "}
                  <span
                    className="font-semibold bg-clip-text text-transparent"
                    style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                  >
                    {r.podcast_name}
                  </span>
                </div>
              </div>
              {already && <span className="text-[10px] text-gray-400">Already featured</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
