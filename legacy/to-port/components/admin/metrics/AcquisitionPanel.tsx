/**
 * AcquisitionPanel
 *
 * Displays acquisition & traffic data from PostHog:
 *   1. Daily visitors area chart
 *   2. Top UTM sources
 *   3. Top referrer domains
 *   4. Top podcasts by votes (by id)
 *
 * Task 21: built as part of the admin Metrics tab rebuild.
 */
import React from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePostHogMetrics } from "@/legacy/to-port/components/admin/metrics/useMetrics";
import { PostHogSourceTag } from "@/legacy/to-port/components/admin/metrics/PostHogSourceTag";
import { POSTHOG_LINKS } from "@/legacy/to-port/components/admin/metrics/posthogLinks";

interface AcquisitionPanelProps {
  duration: number;
}

export function AcquisitionPanel({ duration }: AcquisitionPanelProps) {
  const { metrics, error, isLoading } = usePostHogMetrics(duration);
  const acquisition = metrics?.acquisition;

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <section>
        <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-xl font-semibold">Acquisition &amp; Traffic</h2>
        <PostHogSourceTag
          href={POSTHOG_LINKS.dashboard}
          label="Acquisition from PostHog — open the dLogos Admin Metrics dashboard"
        />
      </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="border">
              <CardHeader className="pb-2">
                <Skeleton className="h-5 w-36" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-48 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    );
  }

  // ── Error ────────────────────────────────────────────────────────────────────
  if (error) {
    return (
      <section>
        <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-xl font-semibold">Acquisition &amp; Traffic</h2>
        <PostHogSourceTag
          href={POSTHOG_LINKS.dashboard}
          label="Acquisition from PostHog — open the dLogos Admin Metrics dashboard"
        />
      </div>
        <p className="text-red-500 text-sm">
          {error instanceof Error ? error.message : "Failed to load acquisition data"}
        </p>
      </section>
    );
  }

  // ── Empty ────────────────────────────────────────────────────────────────────
  if (!acquisition) {
    return (
      <section>
        <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-xl font-semibold">Acquisition &amp; Traffic</h2>
        <PostHogSourceTag
          href={POSTHOG_LINKS.dashboard}
          label="Acquisition from PostHog — open the dLogos Admin Metrics dashboard"
        />
      </div>
        <p className="text-muted-foreground text-sm">
          No acquisition data for this period.
        </p>
      </section>
    );
  }

  const { dailyTraffic, sources, referrers, topPodcasts } = acquisition;

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <section>
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-xl font-semibold">Acquisition &amp; Traffic</h2>
        <PostHogSourceTag
          href={POSTHOG_LINKS.dashboard}
          label="Acquisition from PostHog — open the dLogos Admin Metrics dashboard"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 1. Daily visitors chart */}
        <Card className="border md:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">Daily visitors</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={dailyTraffic}
                  margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#444" opacity={0.1} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    tickMargin={8}
                    tickFormatter={(value: string) => {
                      const d = new Date(value);
                      return d.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      });
                    }}
                  />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value: number) => [
                      value.toLocaleString(),
                      "Visitors",
                    ]}
                    labelFormatter={(label: string) =>
                      new Date(label).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="visitors"
                    stroke="hsl(var(--primary))"
                    fill="hsl(var(--primary) / 0.15)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. Top sources */}
        <Card className="border">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">Top sources</CardTitle>
          </CardHeader>
          <CardContent>
            {sources.length === 0 ? (
              <p className="text-muted-foreground text-sm">No source data.</p>
            ) : (
              <ul className="space-y-2">
                {sources.map((s) => (
                  <li
                    key={s.source}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-foreground truncate max-w-[60%]">
                      {s.source || "(unknown)"}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {s.people.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* 3. Top referrers */}
        <Card className="border">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">Top referrers</CardTitle>
          </CardHeader>
          <CardContent>
            {referrers.length === 0 ? (
              <p className="text-muted-foreground text-sm">No referrer data.</p>
            ) : (
              <ul className="space-y-2">
                {referrers.map((r, idx) => (
                  <li
                    key={`${r.domain}-${idx}`}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-foreground truncate max-w-[60%]">
                      {r.domain || "(direct)"}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {r.people.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* 4. Top podcasts by votes */}
        <Card className="border md:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-medium">
              Top podcasts by votes
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                by podcast id
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {topPodcasts.length === 0 ? (
              <p className="text-muted-foreground text-sm">No podcast data.</p>
            ) : (
              <ul className="space-y-2">
                {topPodcasts.map((p) => (
                  <li
                    key={p.podcastId}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                      {p.podcastId.slice(0, 8)}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {p.votes.toLocaleString()} votes
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
