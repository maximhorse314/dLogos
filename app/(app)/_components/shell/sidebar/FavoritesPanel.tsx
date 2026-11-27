"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { Check, ChevronLeft, ChevronRight, Grid3X3, List, Menu, Plus, Search } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dismissFavoritesNudge, FAVORITES_NUDGE_EVENT, getFavoritesNudgeState } from "@/utils/favoritesNudge";
import type { SidebarFavoriteType } from "@/app/_shared/lib/viewer/favorites";
import { useSidebarState } from "./SidebarFrame";
import { openFavoritesPicker } from "@/app/_shared/onboarding/trigger";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "podcasts", label: "Podcasts" },
  { id: "speakers", label: "Speakers" },
  { id: "nominations", label: "Nominations" },
  { id: "episodes", label: "Episodes" },
] as const;

const SORTS = [
  { value: "recents", label: "Recents" },
  { value: "alphabetical", label: "Alphabetical" },
] as const;

const VIEWS = [
  { value: "list", icon: Menu, label: "List view" },
  { value: "compact", icon: List, label: "Compact view" },
  { value: "grid", icon: Grid3X3, label: "Grid view" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];
type SortBy = (typeof SORTS)[number]["value"];
type ViewMode = (typeof VIEWS)[number]["value"];

/** What the island needs to filter/sort a row — the row itself is server-rendered. */
export interface FavoriteMeta {
  key: string;
  type: SidebarFavoriteType;
  name: string;
  addedAt: number;
}

export interface FavoriteViews {
  collapsed: ReactNode;
  expanded: ReactNode;
}

function openAddFavorites() {
  dismissFavoritesNudge();
  // OnboardingLauncher loads the flow and opens just its favorites pickers: podcasts, speakers, Done.
  openFavoritesPicker();
}

/**
 * "Your Favorites" — the interactive half. Production's LeftSidebar block,
 * with the item rows rendered by `SidebarFavorites` (`views`, keyed by
 * `items[].key`, already in "Recents" order; `ViewerProvider` reads them again
 * after a favourite changes); this island owns only the
 * filter pills, library search, sort/view menu, the "+" nudge ring, and
 * which of each row's two renders (collapsed icon / expanded row) to mount.
 */
export function FavoritesPanel({ items, views }: { items: FavoriteMeta[]; views: Record<string, FavoriteViews> }) {
  const { collapsed } = useSidebarState();

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("recents");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterId>("all");
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);

  // Gold shimmer on the "+" — armed after a first signature, dismissed for
  // good on the first click (localStorage; synced on mount, as production).
  const [nudgeActive, setNudgeActive] = useState(false);
  useEffect(() => {
    const sync = () => setNudgeActive(getFavoritesNudgeState() === "armed");
    sync();
    window.addEventListener(FAVORITES_NUDGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(FAVORITES_NUDGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const onAdd = useCallback(() => {
    setNudgeActive(false);
    openAddFavorites();
  }, []);

  const checkScrollability = useCallback(() => {
    const el = carouselRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 1);
  }, []);

  // The pills only exist while expanded, so measure when they appear.
  useEffect(() => {
    if (collapsed) return undefined;
    checkScrollability();
    window.addEventListener("resize", checkScrollability);
    return () => window.removeEventListener("resize", checkScrollability);
  }, [collapsed, checkScrollability]);

  const scrollCarousel = (direction: "left" | "right") => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollTo({ left: el.scrollLeft + (direction === "right" ? 120 : -120), behavior: "smooth" });
  };

  // Vertical wheel deltas don't scroll a horizontal strip — translate them.
  const handleCarouselWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = carouselRef.current;
    if (el && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY;
  };

  const visible = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const filtered = items.filter(
      (item) => (activeFilter === "all" || item.type === activeFilter) && item.name.toLowerCase().includes(q),
    );
    // Items arrive newest first; only alphabetical needs a sort.
    return sortBy === "alphabetical" ? [...filtered].sort((a, b) => a.name.localeCompare(b.name)) : filtered;
  }, [items, activeFilter, searchQuery, sortBy]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {!collapsed && (
        <div className="px-3 py-3 pb-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider">
              Your Favorites
            </h3>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onAdd}
                  className={clsx(
                    "p-1 rounded hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors",
                    nudgeActive && "nudge-ring",
                  )}
                  aria-label="Add favorites"
                >
                  <Plus className="w-4 h-4 text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba]" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p>Add favorites</p>
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Filter pills */}
          <div className="mb-3 -mx-3">
            <div className="relative flex items-center">
              {canScrollLeft && (
                <>
                  <div className="absolute left-0 z-20 w-12 h-full bg-gradient-to-r from-white dark:from-[#0e0b16] via-white/60 dark:via-[#0e0b16]/60 to-transparent pointer-events-none" />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => scrollCarousel("left")}
                        className="absolute left-0 z-30 w-8 h-8 flex items-center justify-center bg-white/80 dark:bg-[#0e0b16]/80 backdrop-blur-sm rounded-full shadow-lg hover:bg-white dark:hover:bg-[#0e0b16] transition-all duration-200"
                        style={{ marginLeft: "4px" }}
                      >
                        <ChevronLeft className="w-4 h-4 text-gray-400" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p>Scroll left</p>
                    </TooltipContent>
                  </Tooltip>
                </>
              )}

              {/* Constant padding on purpose (production's note: padding tied
                  to scrollability oscillated at the boundary). */}
              <div
                ref={carouselRef}
                className="flex gap-2 overflow-x-auto scrollbar-hide px-3"
                onScroll={checkScrollability}
                onWheel={handleCarouselWheel}
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {FILTERS.map((filter) => (
                  <button
                    type="button"
                    key={filter.id}
                    onClick={() => setActiveFilter(filter.id)}
                    className={clsx(
                      "px-3 py-1.5 text-xs font-medium rounded-full transition-all duration-200 whitespace-nowrap flex-shrink-0",
                      activeFilter === filter.id
                        ? "bg-gray-200 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] border border-gray-300 dark:border-[#3a3152]"
                        : "bg-transparent text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba] border border-transparent",
                    )}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>

              {canScrollRight && (
                <>
                  <div className="absolute right-0 z-20 w-12 h-full bg-gradient-to-l from-white dark:from-[#0e0b16] via-white/60 dark:via-[#0e0b16]/60 to-transparent pointer-events-none" />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => scrollCarousel("right")}
                        className="absolute right-0 z-30 w-8 h-8 flex items-center justify-center bg-white/80 dark:bg-[#0e0b16]/80 backdrop-blur-sm rounded-full shadow-lg hover:bg-white dark:hover:bg-[#0e0b16] transition-all duration-200"
                        style={{ marginRight: "4px" }}
                      >
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p>Scroll right</p>
                    </TooltipContent>
                  </Tooltip>
                </>
              )}
            </div>
          </div>

          {/* Controls: library search + sort/view menu */}
          <div className="flex items-center justify-between">
            <div className="flex items-center flex-1 min-w-0">
              {showSearch ? (
                <div className="relative flex-1 max-w-xs bg-gray-100 dark:bg-[#251d3a] rounded-full px-3 py-2">
                  <div className="flex items-center">
                    <Search className="w-4 h-4 text-gray-500 dark:text-[#7e7287] mr-3" />
                    <input
                      type="text"
                      placeholder="Search in Your Library"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onBlur={() => {
                        if (!searchQuery) setShowSearch(false);
                      }}
                       
                      autoFocus
                      className="flex-1 bg-transparent border-none outline-none text-sm text-gray-700 dark:text-[#a89dba] placeholder-gray-400 dark:placeholder-[#635a6e]"
                    />
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSearch(true)}
                  aria-label="Search in Your Library"
                  className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                >
                  <Search className="w-4 h-4 text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba]" />
                </button>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSortDropdown((open) => !open)}
                aria-expanded={showSortDropdown}
                className="flex items-center gap-1 text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] transition-colors"
              >
                {!showSearch && <span>{SORTS.find((opt) => opt.value === sortBy)?.label}</span>}
                <Menu className="w-4 h-4" />
              </button>

              {showSortDropdown && (
                <div className="absolute top-full right-0 mt-1 bg-white dark:bg-[#0e0b16] border border-gray-200 dark:border-[#251d3a] rounded-lg shadow-lg z-10 min-w-[160px]">
                  <div className="px-3 py-2 text-xs text-gray-400 dark:text-[#635a6e] uppercase tracking-wider border-b border-gray-200 dark:border-[#3a3152]">
                    Sort by
                  </div>
                  {SORTS.map((option) => (
                    <button
                      type="button"
                      key={option.value}
                      onClick={() => {
                        setSortBy(option.value);
                        setShowSortDropdown(false);
                      }}
                      className={clsx(
                        "w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between",
                        sortBy === option.value
                          ? "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]"
                          : "text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba]",
                      )}
                    >
                      <span>{option.label}</span>
                      {sortBy === option.value && <Check className="w-4 h-4 text-gray-700 dark:text-[#a89dba]" />}
                    </button>
                  ))}

                  <div className="px-3 py-2 text-xs text-gray-400 dark:text-[#635a6e] uppercase tracking-wider border-t border-gray-200 dark:border-[#3a3152]">
                    View as
                  </div>
                  <div className="flex items-center justify-center gap-1 p-3">
                    {VIEWS.map((option) => {
                      const Icon = option.icon;
                      return (
                        <Tooltip key={option.value}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={option.label}
                              onClick={() => {
                                setViewMode(option.value);
                                setShowSortDropdown(false);
                              }}
                              className={clsx(
                                "p-2 rounded transition-colors",
                                viewMode === option.value
                                  ? "bg-gray-200 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]"
                                  : "text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba]",
                              )}
                            >
                              <Icon className="w-4 h-4" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="right">
                            <p>{option.label}</p>
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 px-3 pb-3 overflow-y-auto custom-scrollbar">
        {collapsed ? (
          <div className="space-y-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onAdd}
                  className="w-full flex items-center justify-center cursor-pointer transition-all duration-200 rounded-lg px-2 py-2 active:scale-95"
                  aria-label="Add favorites"
                >
                  <span className={clsx("relative inline-flex rounded-lg", nudgeActive && "nudge-ring")}>
                    <div className="relative w-8 h-8 flex-shrink-0 flex items-center justify-center border border-gray-300 dark:border-[#3a3152] rounded-lg transition-colors gradient-btn overflow-hidden hover:bg-gray-100 dark:hover:bg-[#251d3a]">
                      <Plus className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
                    </div>
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={12}>
                <p>Add favorites</p>
              </TooltipContent>
            </Tooltip>
            {visible.map((item) => (
              <Fragment key={item.key}>{views[item.key]?.collapsed}</Fragment>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="text-center py-8 px-4">
            <p className="text-sm text-gray-500 dark:text-[#7e7287]">{searchQuery ? "No results found" : "No favorites yet"}</p>
            {!searchQuery && (
              <>
                <p className="text-xs text-gray-400 dark:text-[#635a6e] mt-1 mb-3">
                  Favorite podcasts and speakers to see them here
                </p>
                <button
                  type="button"
                  onClick={onAdd}
                  className="inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-[#a89dba] border border-gray-300 dark:border-[#3a3152] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-md transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add favorites
                </button>
              </>
            )}
          </div>
        ) : (
          // data-view drives the rows' list/compact/grid styling (group/fav variants).
          <div data-view={viewMode} className={clsx("group/fav", viewMode === "grid" ? "grid grid-cols-2 gap-2" : "space-y-1")}>
            {visible.map((item) => (
              <Fragment key={item.key}>{views[item.key]?.expanded}</Fragment>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
