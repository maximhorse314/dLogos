/**
 * KpiHero
 *
 * BLD-2242's headline number: the aggregate vote-to-share ratio (Σshares /
 * Σvotes) across all active nomination pages in the selected window, plus
 * the all-time Total Nominations count alongside it.
 */
import { Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { KpiDuration, useVoteShareSummary } from "@/components/admin/kpis/useKpis";

interface KpiHeroProps {
  duration: KpiDuration;
}

// Always a plain decimal — no "1 : N" special case for values under 1. That
// case existed before and silently flipped the number's meaning depending on
// which side of 1.0 it landed on (0.5 shown as "1 : 2", 1.5 shown as "1.50"),
// which is confusing precisely because it's inconsistent, not because either
// form is wrong on its own. Extra precision below 0.01 keeps small values
// from collapsing to a meaningless "0.00".
function formatRatio(ratio: number | null): string {
  if (ratio === null) return "—";
  return ratio > 0 && ratio < 0.01 ? ratio.toFixed(4) : ratio.toFixed(2);
}

export function KpiHero({ duration }: KpiHeroProps) {
  const { data, error, isLoading } = useVoteShareSummary(duration);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {[...Array(2)].map((_, i) => (
          <Card key={i} className="border-2">
            <CardContent className="py-8 px-4 flex flex-col items-center">
              <Skeleton className="h-14 w-28 mb-2" />
              <Skeleton className="h-4 w-40" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-red-500 text-sm">
        {error instanceof Error ? error.message : "Failed to load KPI summary"}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
      <Tooltip>
        <TooltipTrigger asChild>
          <Card className="border-2 border-dld-gold2/40">
            <CardContent className="py-8 px-4 flex flex-col items-center">
              <div className="text-6xl font-bold">{formatRatio(data?.ratio ?? null)}</div>
              <div className="mt-2 text-sm text-muted-foreground flex items-center gap-2 text-center">
                Shares per vote <Info className="h-4 w-4 opacity-70" />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {(data?.totalShares ?? 0).toLocaleString()} shares / {(data?.totalVotes ?? 0).toLocaleString()} votes
              </p>
            </CardContent>
          </Card>
        </TooltipTrigger>
        <TooltipContent>
          Shares (share_v1:guest_share) ÷ votes (engage_quick_vote:created) across every active
          nomination page, for the selected window. Sourced from PostHog.
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Card className="border-2">
            <CardContent className="py-8 px-4 flex flex-col items-center">
              <div className="text-6xl font-bold">{(data?.nominationsTotal ?? 0).toLocaleString()}</div>
              <div className="mt-2 text-sm text-muted-foreground flex items-center gap-2 text-center">
                Total nominations <Info className="h-4 w-4 opacity-70" />
              </div>
            </CardContent>
          </Card>
        </TooltipTrigger>
        <TooltipContent>
          Distinct (podcast, guest) pairs with a vote in the selected window (or ever, for &quot;All time&quot;).
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
