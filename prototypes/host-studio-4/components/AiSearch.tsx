"use client";

import React from "react";
import { Search } from "lucide-react";
import { AI_SEARCH_NOTE } from "./studioLogic";

interface AiSearchProps {
  /** Input id, also the prefix for the probe hooks. */
  id: string;
  /** Screen-reader label. The box has no visible one by design. */
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  /** Canned phrasings, offered while the box is empty. */
  examples: string[];
  /** What the resolver made of the query, or null for a plain text search. */
  interpreted: string | null;
}

/**
 * The studio's one search box.
 *
 * The guest board had this and the other three lists did not, which made a
 * host learn a search that worked on one screen. Same markup, same chips, same
 * illustrative note everywhere; only the rules behind it change per surface
 * (see the *_QUERY_RULES tables in studioLogic).
 *
 * The "Read as" chip is the whole honesty of the thing: the query resolves to
 * a filter the tab already has, and the chip names it, so a phrasing we did
 * not understand is visible as a plain text search rather than silently
 * returning the wrong rows.
 */
export function AiSearch({ id, label, placeholder, value, onChange, examples, interpreted }: AiSearchProps) {
  return (
    <div>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
        />
        <label className="sr-only" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          data-ai-search={id}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {interpreted ? (
          <span
            data-search-interpreted
            className="rounded-full bg-dld-violet/10 px-2.5 py-1 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300"
          >
            Read as: {interpreted}
          </span>
        ) : (
          <>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">Try:</span>
            {examples.map((q) => (
              <button
                key={q}
                type="button"
                data-example-query={q}
                onClick={() => onChange(q)}
                className="rounded-full border border-gray-200 px-2.5 py-1 text-[11px] text-gray-500 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/10 dark:hover:text-white"
              >
                {q}
              </button>
            ))}
          </>
        )}
        <span className="ml-auto text-[11px] text-gray-400 dark:text-gray-500">{AI_SEARCH_NOTE}</span>
      </div>
    </div>
  );
}
