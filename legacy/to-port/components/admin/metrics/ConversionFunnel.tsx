/**
 * ConversionFunnel
 *
 * Renders the visitor → voter → sign-up → sharer conversion funnel using
 * PostHog-backed metrics. Each step shows its count as a proportional bar,
 * and consecutive steps are connected by a conversion-rate indicator.
 *
 * Task 20: built as part of the admin Metrics tab rebuild.
 */
import { ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePostHogMetrics } from "@/legacy/to-port/components/admin/metrics/useMetrics";
import { PostHogSourceTag } from "@/legacy/to-port/components/admin/metrics/PostHogSourceTag";
import { POSTHOG_LINKS } from "@/legacy/to-port/components/admin/metrics/posthogLinks";

interface ConversionFunnelProps {
  duration: number;
}

export function ConversionFunnel({ duration }: ConversionFunnelProps) {
  const { metrics, error, isLoading } = usePostHogMetrics(duration);

  if (isLoading) {
    return (
      <Card className="border-2">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-semibold">Conversion Funnel</CardTitle>
          <PostHogSourceTag href={POSTHOG_LINKS.insights.funnel} label="Funnel from PostHog events" />
        </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex flex-col gap-1">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-full rounded" />
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-2 border-red-500/40">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-semibold">Conversion Funnel</CardTitle>
          <PostHogSourceTag href={POSTHOG_LINKS.insights.funnel} label="Funnel from PostHog events" />
        </div>
        </CardHeader>
        <CardContent>
          <p className="text-red-500 text-sm">
            {error instanceof Error ? error.message : "Failed to load funnel data"}
          </p>
        </CardContent>
      </Card>
    );
  }

  const steps = metrics?.funnel?.steps;

  if (!steps || steps.length === 0) {
    return (
      <Card className="border-2">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-semibold">Conversion Funnel</CardTitle>
          <PostHogSourceTag href={POSTHOG_LINKS.insights.funnel} label="Funnel from PostHog events" />
        </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">No funnel data for this period.</p>
        </CardContent>
      </Card>
    );
  }

  const firstCount = steps[0]?.count ?? 0;

  return (
    <Card className="border-2">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-semibold">Conversion Funnel</CardTitle>
          <PostHogSourceTag href={POSTHOG_LINKS.insights.funnel} label="Funnel from PostHog events" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {steps.map((step, index) => {
          const isFirst = index === 0;
          const isLast = index === steps.length - 1;

          // Bar width: proportional to first step count, minimum 4px so something is always visible
          const barPct =
            firstCount > 0
              ? Math.max(4, (step.count / firstCount) * 100)
              : 4;

          return (
            <div key={step.key}>
              {/* Conversion connector — shown above every step except the first.
                  Always names the denominator (e.g. "of voters") because
                  Sign-ups and Sharers are both measured against Voters, so a
                  bare "%" under Sign-ups would wrongly read as Sign-ups → Sharers. */}
              {!isFirst && step.conversionRate !== null && (
                <div className="flex items-center gap-1.5 py-1 pl-1 text-xs text-muted-foreground">
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {step.conversionRate}%{step.conversionOf ? ` of ${step.conversionOf}` : ""}
                  </span>
                </div>
              )}

              {/* Step row */}
              <div className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium">{step.label}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {step.count.toLocaleString()}
                  </span>
                </div>

                {/* Proportional bar */}
                <div className="h-7 w-full rounded bg-primary/10 overflow-hidden">
                  <div
                    className="h-full rounded bg-primary/40"
                    style={{ width: `${barPct}%` }}
                  />
                </div>

                {/* Sharers footnote — points to the canonical DB share data
                    (this funnel step is PostHog-only; per-campaign share records
                    incl. who-shared live in the Nominations panel). */}
                {isLast && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <p className="text-xs text-muted-foreground cursor-default w-fit">
                        Per-campaign share records in the Nominations panel
                      </p>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      This step counts PostHog share events. Durable, anonymous-inclusive
                      per-campaign share records (and who shared) are in the Nominations
                      Taking Off panel above.
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
