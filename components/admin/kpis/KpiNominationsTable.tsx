/**
 * KpiNominationsTable
 *
 * The by-page breakdown beneath the hero ratio: ratio, vote delta (labeled
 * against the selected window), a sparkline scaled to that same window, and
 * the raw votes (DB-canonical) / shares (PostHog, see gotcha g121 for why
 * not nomination_shares) counts.
 */
import { ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from "lucide-react";
import { LineChart, Line, ResponsiveContainer } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { GoldRingAvatar } from "@/components/v3";
import { cn } from "@/utils/utils";
import { KpiDuration, KpiNominationItem } from "@/components/admin/kpis/useKpis";

function Sparkline({ data }: { data: { date: string; value: number }[] }) {
  return (
    <div style={{ width: 90, height: 28, flexShrink: 0 }}>
      <ResponsiveContainer width={90} height={28}>
        <LineChart data={data}>
          <Line dataKey="value" dot={false} stroke="hsl(var(--primary))" strokeWidth={1.5} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** "vs yesterday" / "vs last week" / "vs last month" — matches the selected duration. */
function comparisonLabel(duration: KpiDuration): string | null {
  if (duration === "all") return null;
  if (duration === 1) return "vs yesterday";
  if (duration === 7) return "vs last week";
  if (duration === 30) return "vs last month";
  return `vs the previous ${duration} days`;
}

function DeltaChip({ pctChange, duration }: { pctChange: number | null; duration: KpiDuration }) {
  const label = comparisonLabel(duration);
  if (pctChange === null || label === null) return <span className="text-xs text-muted-foreground">—</span>;
  const isUp = pctChange >= 0;
  const ArrowIcon = isUp ? ArrowUp : ArrowDown;
  return (
    <span className={cn("inline-flex flex-col items-end text-xs font-medium", isUp ? "text-green-500" : "text-red-500")}>
      <span className="inline-flex items-center gap-0.5">
        <ArrowIcon className="w-3 h-3" />
        {Math.abs(pctChange).toFixed(0)}%
      </span>
      <span className="text-[10px] text-muted-foreground font-normal">{label}</span>
    </span>
  );
}

function formatRatio(ratio: number | null): string {
  if (ratio === null) return "—";
  return ratio.toFixed(2);
}

function Row({ item, duration }: { item: KpiNominationItem; duration: KpiDuration }) {
  return (
    <div className="flex items-center gap-4 py-4 px-2 border-b border-border last:border-0">
      <GoldRingAvatar name={item.nomineeName ?? "?"} imageUrl={item.nomineeImageUrl} size="sm" />

      <div className="flex-1 min-w-0">
        {item.nominationUrl ? (
          <a href={item.nominationUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-sm hover:underline truncate block">
            {item.nomineeName ?? "Unknown"}
          </a>
        ) : (
          <p className="font-semibold text-sm truncate">{item.nomineeName ?? "Unknown"}</p>
        )}
        <p className="text-xs text-muted-foreground truncate">{item.podcastName}</p>
      </div>

      <div className="text-right flex-shrink-0 w-14">
        <p className="text-sm font-bold tabular-nums">{formatRatio(item.ratio)}</p>
        <p className="text-xs text-muted-foreground">shares/vote</p>
      </div>

      <div className="flex-shrink-0 w-24 flex justify-end">
        <DeltaChip pctChange={item.pctChange} duration={duration} />
      </div>

      {item.sparkline.length > 0 && <Sparkline data={item.sparkline} />}

      <div className="text-right flex-shrink-0 w-16">
        <p className="text-sm font-bold">{item.votesTotal.toLocaleString()}</p>
        <p className="text-xs text-muted-foreground">votes</p>
      </div>

      <div className="text-right flex-shrink-0 w-16">
        <p className="text-sm font-bold">{item.sharesWindow.toLocaleString()}</p>
        <p className="text-xs text-muted-foreground">shares</p>
      </div>
    </div>
  );
}

interface KpiNominationsTableProps {
  items: KpiNominationItem[];
  isLoading: boolean;
  error: unknown;
  duration: KpiDuration;
  page: number;
  hasMore: boolean;
  onPageChange: (page: number) => void;
}

export function KpiNominationsTable({ items, isLoading, error, duration, page, hasMore, onPageChange }: KpiNominationsTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(6)].map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500 text-sm">{error instanceof Error ? error.message : "Failed to load nominations"}</p>;
  }

  if (items.length === 0) {
    return <p className="text-muted-foreground text-sm py-6 text-center">No nominations match this filter.</p>;
  }

  return (
    <div>
      {items.map((item) => (
        <Row key={`${item.podcastId}:${item.nomineeProfileId}`} item={item} duration={duration} />
      ))}

      <div className="flex items-center justify-between pt-4">
        <p className="text-xs text-muted-foreground">Page {page}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-full text-xs font-medium border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Previous
          </button>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={!hasMore}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-full text-xs font-medium border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
