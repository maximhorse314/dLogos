"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, ClipboardCheck } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useAdminSeedingOverview, type SeedingOverviewSort } from "@/hooks/useAdminSeedingOverview";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SeedingTrackerRow } from "./seedingTracker/SeedingTrackerRow";
import type { PageType } from "./seedingTracker/types";
import { SocialFeedModal, type SocialFeedTarget } from "@/components/admin/socialFeed/SocialFeedModal";

type FilterType = "all" | PageType;

const FILTERS: ReadonlyArray<{ value: FilterType; label: string }> = [
  { value: "all",        label: "All" },
  { value: "podcast",    label: "Podcasts" },
  { value: "nomination", label: "Nominations" },
  { value: "speaker",    label: "Speakers" },
];

const SORT_OPTIONS: ReadonlyArray<{ value: SeedingOverviewSort; label: string }> = [
  { value: "recency_desc", label: "Recently seeded" },
  { value: "recency_asc",  label: "Oldest seeded" },
  { value: "seeded_desc",  label: "Most complete" },
  { value: "seeded_asc",   label: "Least complete" },
];

const PAGE_SIZE = 50;

export function SeedingTrackerSection() {
  const [filter, setFilter] = useState<FilterType>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sort, setSort] = useState<SeedingOverviewSort>("recency_desc");
  const [offset, setOffset] = useState(0);
  const [socialFeedTarget, setSocialFeedTarget] = useState<SocialFeedTarget | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setOffset(0);
  }, [filter, sort]);

  const params = useMemo(
    () => ({ type: filter, search: debouncedSearch, limit: PAGE_SIZE, offset, sort }),
    [filter, debouncedSearch, offset, sort]
  );

  const { rows, total, isLoading, error } = useAdminSeedingOverview(params);

  const canLoadMore = rows.length > 0 && offset + rows.length < total;

  return (
    <TooltipProvider delayDuration={100}>
      <Card className="border-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <ClipboardCheck className="h-6 w-6 text-primary" />
            Seeding Tracker
          </CardTitle>
          <CardDescription>
            Pages admins have seeded — newest first. Search by name or handle.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search pages..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full h-10 pl-9 pr-3 border rounded-md text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={
                  filter === f.value
                    ? "px-3 py-1.5 rounded-md text-sm font-medium bg-purple-600 text-white"
                    : "px-3 py-1.5 rounded-md text-sm font-medium bg-muted text-muted-foreground hover:bg-muted/80"
                }
              >
                {f.label}
              </button>
            ))}
            <div className="ml-auto flex items-center gap-3">
              {!isLoading && !error && (
                <span className="text-xs text-muted-foreground">
                  {total.toLocaleString()} pages
                </span>
              )}
              <Select value={sort} onValueChange={(value) => setSort(value as SeedingOverviewSort)}>
                <SelectTrigger className="w-[180px] h-8 text-xs">
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-md border border-border overflow-hidden">
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,2fr)_190px_90px] items-center gap-3 px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide bg-muted/50 border-b border-border">
              <span>Page</span>
              <span>Type</span>
              <span>Seeded Sections</span>
              <span aria-hidden />
              <span className="text-right">Last Seeded</span>
            </div>

            {isLoading && rows.length === 0 ? (
              <div className="divide-y divide-border">
                {[...Array(6)].map((_, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,2fr)_190px_90px] items-center gap-3 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-9 w-9 rounded-md" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    </div>
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-7 w-36 ml-auto rounded-md" />
                    <Skeleton className="h-3 w-12 ml-auto" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="p-8 text-center">
                <p className="text-red-500 mb-3">Failed to load seeding overview.</p>
                <Button variant="outline" size="sm" onClick={() => location.reload()}>
                  Retry
                </Button>
              </div>
            ) : rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                {debouncedSearch.length > 0
                  ? `No pages match "${debouncedSearch}".`
                  : "No seeded pages yet."}
              </div>
            ) : (
              <div>
                {rows.map((row) => (
                  <SeedingTrackerRow
                    key={`${row.page_type}:${row.page_id}`}
                    row={row}
                    onOpenSocialFeed={setSocialFeedTarget}
                  />
                ))}
              </div>
            )}
          </div>

          {canLoadMore && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => setOffset(offset + PAGE_SIZE)}
                disabled={isLoading}
              >
                {isLoading ? "Loading..." : "Load more"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <SocialFeedModal target={socialFeedTarget} onClose={() => setSocialFeedTarget(null)} />
    </TooltipProvider>
  );
}
