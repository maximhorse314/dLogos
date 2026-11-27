import { BrowseToolbar } from "@/components/browse-delphi/BrowseToolbar";
import type { ExploreTag, SortKey } from "./types";

const SORT_OPTIONS = [
  ["trending", "Trending"],
  ["new", "New"],
  ["most", "Most voted"],
] as const satisfies ReadonlyArray<readonly [SortKey, string]>;

/**
 * /explore's toolbar: the shared browse toolbar (category dropdown, search,
 * sort on one row) with explore's tags and its three real sorts (7-day
 * trending, real creation date, all-time most). Fully controlled — all state
 * lives in ExploreDelphi so the grid, shelves and rails read one source.
 */
export function ExploreToolbar({
  query,
  tags,
  sort,
  tagList,
  active,
  onQuery,
  isSearching = false,
  onToggleTag,
  onClearTags,
  onSort,
  onClear,
}: {
  query: string;
  tags: readonly string[];
  sort: SortKey;
  tagList: ExploreTag[];
  /** Anything narrowing or reordering — shows the Clear affordance. */
  active: boolean;
  onQuery: (q: string) => void;
  /** A search request is in flight — asking the server, not filtering. */
  isSearching?: boolean;
  onToggleTag: (slug: string) => void;
  onClearTags: () => void;
  onSort: (sort: SortKey) => void;
  onClear: () => void;
}) {
  return (
    <BrowseToolbar<SortKey>
      placeholder="Search guests, shows, and nominations..."
      query={query}
      selected={tags}
      pillList={tagList.map((tag) => ({ key: tag.slug, label: tag.label, count: tag.count }))}
      sort={sort}
      sortOptions={SORT_OPTIONS}
      sortLabel="Sort nominations"
      active={active}
      onQuery={onQuery}
      onTogglePill={onToggleTag}
      onClearPills={onClearTags}
      onSort={onSort}
      onClear={onClear}
      isSearching={isSearching}
    />
  );
}
