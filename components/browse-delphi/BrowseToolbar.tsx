import { Search } from "lucide-react";
import s from "@/components/explore-delphi/explore.module.css";
import type { BrowsePillOption } from "./types";
import { CategoryDropdown } from "./CategoryDropdown";

/**
 * The one toolbar for /explore, /podcasts and /speakers (ExploreToolbar wraps
 * it): a category dropdown (hidden entirely when the loaded set carries no
 * categories — e.g. speakers with no category data), search, and an N-way sort
 * segment, on one row. Fully controlled. `pillList` carries domains either way —
 * frequency-derived for speakers, the fixed FEATURED_DOMAINS order for
 * podcasts — the toolbar itself doesn't care which, it toggles/filters on
 * `pill.key` and displays `pill.label`.
 */
export function BrowseToolbar<K extends string>({
  placeholder,
  query,
  selected,
  pillList,
  sort,
  sortOptions,
  active,
  onQuery,
  onTogglePill,
  onClearPills,
  onSort,
  onClear,
  isSearching = false,
  sortLabel = "Sort",
}: {
  placeholder: string;
  query: string;
  selected: readonly string[];
  pillList: BrowsePillOption[];
  sort: K;
  sortOptions: ReadonlyArray<readonly [K, string]>;
  active: boolean;
  onQuery: (q: string) => void;
  onTogglePill: (key: string) => void;
  onClearPills: () => void;
  onSort: (sort: K) => void;
  onClear: () => void;
  /** A search request is in flight — the page is asking the server, not filtering. */
  isSearching?: boolean;
  /** Accessible name for the sort segment. */
  sortLabel?: string;
}) {
  return (
    <div className={`${s.toolbar} ${s.toolbarOne}`} data-delphi-toolbar>
      <div className={s.container}>
        {/* One row: categories, search, sort. Under 720px the search takes the
            first row and categories (left) and sort (right) share the second. */}
        <div className={s.toolbarOneRow}>
          {pillList.length > 0 && (
            <CategoryDropdown options={pillList} selected={selected} onToggle={onTogglePill} onClear={onClearPills} />
          )}
          <label className={s.searchWrap}>
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              className={s.searchInput}
              placeholder={placeholder}
              aria-label={placeholder}
              value={query}
              onChange={(event) => onQuery(event.target.value)}
            />
            {/* Says the page is asking the server rather than filtering what it
                already had. aria-live so it is announced, not just seen. */}
            {isSearching && (
              <span className={s.searching} aria-live="polite" data-searching>
                Searching...
              </span>
            )}
          </label>
          {/* Sort and Clear share the right-hand cell, so the search stays
              centred on the page whatever those two add up to. */}
          <div className={s.toolbarEnd}>
            <div className={s.sortSeg} role="group" aria-label={sortLabel}>
              {sortOptions.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sort === key}
                  className={sort === key ? `${s.sortSegBtn} ${s.sortSegOn}` : s.sortSegBtn}
                  onClick={() => onSort(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {active && (
              <button type="button" className={s.clearBtn} onClick={onClear}>
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
