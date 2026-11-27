"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import { CardsSkeleton } from "../primitives/SectionSkeleton";
import type { SearchScope } from "./SearchResults";

const SearchResults = dynamic(() => import("./SearchResults").then((m) => m.SearchResults), {
  ssr: false,
  loading: () => (
    <div className={s.container}>
      <section className={s.section}>
        <CardsSkeleton cards={6} className={s.grid} cardClassName="h-[300px]" />
      </section>
    </div>
  ),
});

/** Two characters make a query. */
const MIN_CHARS = 2;

/**
 * THE BROWSE PAGES' TOOLBAR AND SEARCH: the one-row toolbar (Pages `BrowseToolbar`) with the
 * category cell (`categories`), the search box (the page's main control, loaded with it) and the
 * sort cell (`sort`); then EITHER the page's server-rendered sections (`children`, untouched while
 * the box holds less than a query) OR the results of a typed query. The results' code loads when
 * the box is focused (`SearchResults`, which asks the `searchBrowse` Server Action).
 */
export function BrowseSearch({
  scope,
  placeholder,
  categories,
  sort,
  returnTo,
  pledgingUi,
  children,
}: {
  scope: SearchScope;
  placeholder: string;
  categories?: ReactNode;
  sort: ReactNode;
  /** This page's own App Router path, the flow's `back=`. */
  returnTo: string;
  pledgingUi: boolean;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const active = query.trim().length >= MIN_CHARS;

  return (
    <>
      <div className={`${s.toolbar} ${s.toolbarOne}`} data-browse-toolbar>
        <div className={s.container}>
          {/* One row: categories, search, sort. Under 720px the search takes the first row and
              categories (left) and sort (right) share the second. */}
          <div className={s.toolbarOneRow}>
            {categories}
            <label className={s.searchWrap}>
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                className={s.searchInput}
                placeholder={placeholder}
                aria-label={placeholder}
                value={query}
                onFocus={() => void import("./SearchResults")}
                onChange={(event) => setQuery(event.target.value)}
              />
              {active && searching && (
                <span className={s.searching} aria-live="polite" data-searching>
                  Searching...
                </span>
              )}
            </label>
            {sort}
          </div>
        </div>
      </div>

      {active ? (
        <SearchResults scope={scope} query={query} returnTo={returnTo} pledgingUi={pledgingUi} onClear={() => setQuery("")} onSearching={setSearching} />
      ) : (
        children
      )}
    </>
  );
}
