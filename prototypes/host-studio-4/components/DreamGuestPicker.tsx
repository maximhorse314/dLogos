"use client";

import React, { useEffect, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { imageUrlOr } from "@/lib/images/renderable";
import { initialsOf } from "./initials";
import { formatFollowers, searchProdProfiles } from "./prodStudio";
import type { ProfileHit } from "./prodStudio";

interface DreamGuestPickerProps {
  picks: string[];
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
}

const DEBOUNCE_MS = 300;

/**
 * The onboarding "dream guests" input: type a name, pick it off dLogos's real
 * speaker search, or add it as written when we have never heard of them.
 * Controlled — the WIZARD owns the picks so they survive step navigation and
 * are committed to the board (studio.startNomination) when the host moves on,
 * not on every keystroke.
 *
 * The search is prod's own /profiles/search (CORS-open), so the suggestions a
 * sales prospect sees are the real directory: real names, real photos, real
 * follower counts. Searching never blocks adding: the free-text row is always
 * offered, because a host's dream guest not being in our index yet is normal.
 */
export function DreamGuestPicker({ picks, onAdd, onRemove }: DreamGuestPickerProps) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ProfileHit[]>([]);
  const [searching, setSearching] = useState(false);
  // Failure shows the free-add path rather than an error wall: the input's
  // job is collecting names, and that works with the search down.
  const [searchDown, setSearchDown] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const changeQuery = (next: string) => {
    setQuery(next);
    if (next.trim().length < 2) {
      setHits([]);
      setSearching(false);
    } else {
      setSearching(true);
    }
  };

  useEffect(() => {
    const q = query.trim();
    abortRef.current?.abort();
    if (q.length < 2) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const t = window.setTimeout(() => {
      searchProdProfiles(q, ctrl.signal)
        .then((rows) => {
          if (ctrl.signal.aborted) return;
          setHits(rows);
          setSearchDown(false);
        })
        .catch((e: Error) => {
          if (ctrl.signal.aborted || e.name === "AbortError") return;
          setHits([]);
          setSearchDown(true);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const picked = (name: string) => picks.some((p) => p.toLowerCase() === name.toLowerCase());
  const add = (name: string) => {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean || picked(clean)) return;
    onAdd(clean);
    changeQuery("");
    setHits([]);
  };

  const q = query.trim();
  // Already-picked names drop out of the results: a hit you cannot add is not
  // a result (the same rule the cause search follows).
  const visibleHits = hits.filter((h) => !picked(h.name));
  const exactHit = visibleHits.some((h) => h.name.toLowerCase() === q.toLowerCase());

  return (
    <div data-dream-guests>
      {picks.length > 0 && (
        <ul data-dream-picks className="mb-4 flex flex-wrap gap-2">
          {picks.map((name) => (
            <li
              key={name}
              className="flex items-center gap-1.5 rounded-full border border-dld-violet/40 bg-dld-violet/[0.07] py-1.5 pl-3.5 pr-2 text-sm font-medium text-gray-900 dark:text-white"
            >
              {name}
              <button
                type="button"
                aria-label={`Remove ${name}`}
                data-dream-remove={name}
                onClick={() => onRemove(name)}
                className="rounded-full p-0.5 text-gray-400 transition-colors hover:text-gray-900 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
        />
        <input
          data-dream-search
          type="search"
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter takes the top suggestion when there is one, the typed name
            // when there is not — the fast path either way.
            if (e.key === "Enter" && q) {
              e.preventDefault();
              add(visibleHits[0]?.name ?? q);
            }
          }}
          placeholder="Naval Ravikant, Esther Perel, a name only you would book…"
          aria-label="Search for a dream guest"
          className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
        />
      </div>

      {q.length >= 2 && (
        <ul data-dream-results className="mt-2 space-y-1.5">
          {visibleHits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                data-dream-hit={h.id}
                onClick={() => add(h.name)}
                className="flex w-full items-center gap-3 rounded-lg border border-gray-200 bg-white p-2.5 text-left transition-colors hover:border-dld-violet/40 dark:border-white/10 dark:bg-gray-950"
              >
                {h.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img>, initials handle the broken-avatar case via CSS fallback below.
                  <img
                    src={imageUrlOr(h.imageUrl, "")}
                    alt=""
                    className="h-8 w-8 flex-shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gray-100 text-[11px] font-semibold text-gray-500 dark:bg-white/10 dark:text-gray-300">
                    {initialsOf(h.name)}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{h.name}</span>
                  <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                    {[h.handle, h.followers > 0 ? `${formatFollowers(h.followers)} follower${h.followers === 1 ? "" : "s"}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex-shrink-0 text-sm font-medium text-dld-violet">Add</span>
              </button>
            </li>
          ))}

          {/* The free path is always there: a dream guest we have never
              indexed is a normal answer, not an error. */}
          {!exactHit && !picked(q) && (
            <li>
              <button
                type="button"
                data-dream-add-free
                onClick={() => add(q)}
                className="flex w-full items-center gap-2 rounded-lg border border-dashed border-gray-300 p-2.5 text-left text-sm text-gray-600 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/15 dark:text-gray-300 dark:hover:text-white"
              >
                <Plus className="h-4 w-4 flex-shrink-0 text-dld-violet" />
                Add &ldquo;{q}&rdquo;
                {searching && <span className="ml-auto text-xs text-gray-400">searching…</span>}
                {searchDown && !searching && (
                  <span className="ml-auto text-xs text-gray-400">search unavailable, added as written</span>
                )}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
