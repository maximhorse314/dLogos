/**
 * CoreCards
 *
 * Renders four count cards (Active Shapers, Total Votes, Unique Voters, New Sign-ups)
 * using PostHog-backed metrics. Each card is clickable and opens MetricChartDialog.
 *
 * Task 18: built as part of the admin Metrics tab rebuild.
 */
import { useState } from "react";
import { Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AllowedMetric } from "@/legacy/to-port/api/v2/metrics";
import { usePostHogMetrics } from "@/legacy/to-port/components/admin/metrics/useMetrics";
import { PostHogSourceTag } from "@/legacy/to-port/components/admin/metrics/PostHogSourceTag";
import { POSTHOG_LINKS } from "@/legacy/to-port/components/admin/metrics/posthogLinks";
import { MetricChartDialog } from "@/legacy/to-port/components/metrics/MetricChartDialog";

interface CoreCardsProps {
  duration: number;
}

export function CoreCards({ duration }: CoreCardsProps) {
  const { metrics, error, isLoading } = usePostHogMetrics(duration);

  const [selectedMetric, setSelectedMetric] = useState<{
    metric: AllowedMetric;
    title: string;
  } | null>(null);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-6">
        {[...Array(4)].map((_, index) => (
          <Card key={index} className="border-2">
            <CardContent className="py-6 px-4 flex flex-col items-center">
              <Skeleton className="h-12 w-20 mb-2" />
              <Skeleton className="h-4 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-red-500">
        {error instanceof Error ? error.message : "Failed to load metrics"}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-6">
        {/* Active Shapers */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Card
              className="border-2 hover:border-primary/50 transition-colors duration-200 cursor-pointer"
              onClick={() => setSelectedMetric({ metric: "activeShapers", title: "Active Shapers" })}
            >
              <CardContent className="py-6 px-4 flex flex-col items-center">
                <div className="text-5xl font-bold">
                  {(metrics?.activeShapers ?? 0).toLocaleString()}
                </div>
                <div className="mt-2 text-sm text-muted-foreground flex items-center gap-2 text-center">
                  Active shapers <Info className="h-4 w-4 opacity-70" />
                </div>
              </CardContent>
            </Card>
          </TooltipTrigger>
          <TooltipContent>
            Unique people who voted, nominated, commented, favorited, or shared (click to view chart)
          </TooltipContent>
        </Tooltip>

        {/* Total Votes */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Card
              className="border-2 hover:border-primary/50 transition-colors duration-200 cursor-pointer"
              onClick={() => setSelectedMetric({ metric: "totalVotes", title: "Total Votes" })}
            >
              <CardContent className="py-6 px-4 flex flex-col items-center">
                <div className="text-5xl font-bold">
                  {(metrics?.totalVotes ?? 0).toLocaleString()}
                </div>
                <div className="mt-2 text-sm text-muted-foreground flex items-center gap-2 text-center">
                  Total votes <Info className="h-4 w-4 opacity-70" />
                </div>
              </CardContent>
            </Card>
          </TooltipTrigger>
          <TooltipContent>Total votes cast (click to view chart)</TooltipContent>
        </Tooltip>

        {/* Unique Voters */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Card
              className="border-2 hover:border-primary/50 transition-colors duration-200 cursor-pointer"
              onClick={() => setSelectedMetric({ metric: "uniqueVoters", title: "Unique Voters" })}
            >
              <CardContent className="py-6 px-4 flex flex-col items-center">
                <div className="text-5xl font-bold">
                  {(metrics?.uniqueVoters ?? 0).toLocaleString()}
                </div>
                <div className="mt-2 text-sm text-muted-foreground flex items-center gap-2 text-center">
                  Unique voters <Info className="h-4 w-4 opacity-70" />
                </div>
              </CardContent>
            </Card>
          </TooltipTrigger>
          <TooltipContent>Distinct people who voted (click to view chart)</TooltipContent>
        </Tooltip>

        {/* New Sign-ups */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Card
              className="border-2 hover:border-primary/50 transition-colors duration-200 cursor-pointer"
              onClick={() => setSelectedMetric({ metric: "signups", title: "New Sign-ups" })}
            >
              <CardContent className="py-6 px-4 flex flex-col items-center">
                <div className="text-5xl font-bold">
                  {(metrics?.signups ?? 0).toLocaleString()}
                </div>
                <div className="mt-2 text-sm text-muted-foreground flex items-center gap-2 text-center">
                  New sign-ups <Info className="h-4 w-4 opacity-70" />
                </div>
              </CardContent>
            </Card>
          </TooltipTrigger>
          <TooltipContent>New account sign-ups (click to view chart)</TooltipContent>
        </Tooltip>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Tracked activity on dlogos.xyz — vote totals are canonical in the Nominations panel below.
        </p>
        <PostHogSourceTag
          href={POSTHOG_LINKS.dashboard}
          label="Core counts from PostHog — open the dLogos Admin Metrics dashboard"
        />
      </div>

      {/* Chart Dialog */}
      {selectedMetric && (
        <MetricChartDialog
          open={!!selectedMetric}
          onOpenChange={(open) => !open && setSelectedMetric(null)}
          metric={selectedMetric.metric}
          title={selectedMetric.title}
        />
      )}
    </>
  );
}
