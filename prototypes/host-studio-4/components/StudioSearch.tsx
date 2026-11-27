"use client";

import React, { useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { countHits, RECOMMENDED_SEARCHES, searchStudio } from "./studioLogic";
import type { SearchHit } from "./studioLogic";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface StudioSearchProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/**
 * One field over everything the studio holds.
 *
 * A result is not a link to a tab, it is the row itself: picking a guest opens
 * that guest's drawer, picking a sponsor opens their relationship modal,
 * picking a question opens the question. Landing a host on the right tab and
 * leaving them to find the row again is the thing that makes people stop using
 * search.
 *
 * Opening those drawers is why the studio's open-ids live in useStudio rather
 * than in each tab: the shell fires them before the tab is even mounted.
 */
export function StudioSearch({ studio, onNavigate }: StudioSearchProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const groups = useMemo(
    () =>
      searchStudio(query, {
        guests: studio.guests,
        fans: studio.fans,
        topics: studio.topics,
        episodes: studio.episodes,
        sponsors: studio.sponsors,
      }),
    [query, studio.guests, studio.fans, studio.topics, studio.episodes, studio.sponsors]
  );

  const total = countHits(groups);
  const typed = query.trim().length >= 2;

  const close = () => setOpen(false);

  const runQuery = (q: string) => {
    setQuery(q);
    setOpen(true);
    inputRef.current?.focus();
  };

  const pick = (hit: SearchHit) => {
    studio.recordSearch(query);
    setOpen(false);
    onNavigate(hit.tab);
    if (hit.group === "guests") studio.openGuest(hit.targetId);
    if (hit.group === "fans") studio.openFan(hit.targetId);
    if (hit.group === "topics") studio.openTopic(hit.targetId);
    if (hit.group === "sponsors") studio.openSponsor(hit.targetId);
  };

  const chip =
    "rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/10 dark:text-gray-300 dark:hover:text-white";

  return (
    <div
      className="relative w-full min-w-0 sm:w-[280px]"
      onBlur={(e) => {
        // Only when focus has left the whole control: a click on a result is a
        // blur of the input, and closing on that would cancel the click.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <label className="sr-only" htmlFor="studio-search">
        Search your studio
      </label>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
        />
        <input
          id="studio-search"
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls="studio-search-results"
          autoComplete="off"
          data-studio-search
          value={query}
          placeholder="Search guests, fans, questions"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              close();
              return;
            }
            if (e.key === "Enter" && typed) studio.recordSearch(query);
          }}
          className="w-full rounded-lg border border-gray-200 bg-transparent py-2 pl-9 pr-8 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:text-white"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            data-studio-search-clear
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-900 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          id="studio-search-results"
          data-studio-search-panel
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-[70vh] overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-xl dark:border-white/10 dark:bg-gray-900"
        >
          {!typed ? (
            <div className="space-y-4">
              <div>
                <div className="text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                  Try one of these
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {RECOMMENDED_SEARCHES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      data-search-recommended={q}
                      onClick={() => runQuery(q)}
                      className={chip}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {studio.recentSearches.length > 0 && (
                <div data-search-recent>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                    You searched
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {studio.recentSearches.map((q) => (
                      <button
                        key={q}
                        type="button"
                        data-search-recent-item={q}
                        onClick={() => runQuery(q)}
                        className={chip}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : total === 0 ? (
            <p data-search-empty className="px-1 py-3 text-sm text-gray-500 dark:text-gray-400">
              Nothing matches &ldquo;{query.trim()}&rdquo;. Names, handles, questions, episode titles and
              sponsors are all searchable.
            </p>
          ) : (
            <div className="space-y-3">
              {groups.map((g) => (
                <div key={g.id} data-search-group={g.id}>
                  <div className="px-1 text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                    {g.label}
                  </div>
                  <ul className="mt-1">
                    {g.hits.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          data-search-hit={h.id}
                          data-search-hit-group={h.group}
                          onClick={() => pick(h)}
                          className="w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:hover:bg-white/[0.06]"
                        >
                          <span className="block truncate text-sm text-gray-900 dark:text-white">
                            {h.label}
                          </span>
                          <span className="font-mono block truncate text-[11px] text-gray-500 dark:text-gray-400">
                            {h.detail}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="px-1 pt-1 text-[11px] text-gray-400 dark:text-gray-500">
                {total} result{total === 1 ? "" : "s"} across {groups.length} section
                {groups.length === 1 ? "" : "s"}.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
