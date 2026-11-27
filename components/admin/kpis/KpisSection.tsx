/**
 * KpisSection
 *
 * BLD-2242 — Product KPI dashboard. Tab shell beside the admin Metrics tab:
 * owns the duration selector, the hero ratio, and the by-page table's
 * search/filter/sort/pagination.
 */
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TooltipProvider } from "@/components/ui/tooltip";
import { KpiHero } from "@/components/admin/kpis/KpiHero";
import { EntityOption, KpiEntityFilter } from "@/components/admin/kpis/KpiEntityFilter";
import { KpiNominationsTable } from "@/components/admin/kpis/KpiNominationsTable";
import { KpiDuration, KpiSortMode, useKpiNominations } from "@/components/admin/kpis/useKpis";

const DURATION_OPTIONS: { value: string; label: string }[] = [
  { value: "1", label: "1 Day" },
  { value: "7", label: "7 Days" },
  { value: "30", label: "30 Days" },
  { value: "all", label: "All time" },
];

const titleMap: Record<string, string> = { "1": "Today", "7": "This Week", "30": "This Month", all: "All Time" };

const SORT_OPTIONS: { mode: KpiSortMode; label: string }[] = [
  { mode: "recent", label: "Most Recent" },
  { mode: "velocity", label: "Most Votes" },
  { mode: "best_ratio", label: "Best Ratio" },
  { mode: "most_shared", label: "Most Shared" },
];

async function searchPodcasts(query: string): Promise<EntityOption[]> {
  const res = await fetch(`/api/v2/podcasts?search=${encodeURIComponent(query)}&limit=8`);
  const json = await res.json();
  if (!json.success) return [];
  return ((json.data?.podcasts ?? []) as Array<{ id: string; name: string }>).map((p) => ({
    id: p.id,
    label: p.name,
  }));
}

async function searchGuests(query: string): Promise<EntityOption[]> {
  const res = await fetch(`/api/v2/profiles/search?name=${encodeURIComponent(query)}&limit=8`);
  const json = await res.json();
  if (!json.success) return [];
  return ((json.data ?? []) as Array<{ id: string; first_name?: string; last_name?: string; x_handle?: string }>).map(
    (p) => ({
      id: p.id,
      label: [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.x_handle || "Unknown",
    })
  );
}

function parseDuration(value: string): KpiDuration {
  return value === "all" ? "all" : Number(value);
}

export default function KpisSection() {
  const [duration, setDuration] = useState<KpiDuration>(7);
  const [mode, setMode] = useState<KpiSortMode>("recent");
  const [podcastFilter, setPodcastFilter] = useState<EntityOption | null>(null);
  const [guestFilter, setGuestFilter] = useState<EntityOption | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Debounce the free-text filter before it hits the API.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Any filter/sort/search change invalidates the current page.
  useEffect(() => {
    setPage(1);
  }, [duration, mode, podcastFilter?.id, guestFilter?.id, search]);

  const { items, hasMore, error, isLoading } = useKpiNominations({
    mode,
    days: duration,
    podcastId: podcastFilter?.id ?? null,
    nomineeProfileId: guestFilter?.id ?? null,
    search,
    page,
    limit: 10,
  });

  return (
    <TooltipProvider>
      <div className="space-y-8">
        {/* Header row: period title + duration selector */}
        <div className="flex items-center justify-between">
          <h2 className="text-3xl font-bold">{titleMap[String(duration)]}</h2>
          <Select value={String(duration)} onValueChange={(v) => setDuration(parseDuration(v))}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Select duration" />
            </SelectTrigger>
            <SelectContent>
              {DURATION_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <KpiHero duration={duration} />

        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Nominations by vote-to-share ratio</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Votes are DB-canonical; shares are from PostHog (share_v1:guest_share). Only nominations voted on
              in the selected window are shown (switch to &quot;All time&quot; to see everything).
            </p>
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-[240px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 z-10 w-4 h-4 text-gray-500 dark:text-gray-400 pointer-events-none" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Find a nomination…"
                className="w-full h-9 pl-9 pr-3 rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.04] text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 text-sm focus-visible:outline-none focus-visible:border-dld-gold2/60 focus-visible:ring-2 focus-visible:ring-dld-gold2/30 transition-colors duration-150"
              />
            </div>
            <KpiEntityFilter placeholder="Filter by podcast…" selected={podcastFilter} onSelect={setPodcastFilter} search={searchPodcasts} />
            <KpiEntityFilter placeholder="Filter by guest…" selected={guestFilter} onSelect={setGuestFilter} search={searchGuests} />

            <Select value={mode} onValueChange={(v) => setMode(v as KpiSortMode)}>
              <SelectTrigger className="w-[160px] ml-auto">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.mode} value={opt.mode}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <KpiNominationsTable
            items={items}
            isLoading={isLoading}
            error={error}
            duration={duration}
            page={page}
            hasMore={hasMore}
            onPageChange={setPage}
          />
        </section>
      </div>
    </TooltipProvider>
  );
}
