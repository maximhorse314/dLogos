import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { AllowedMetric, DailyValue, DailyVoterSharing } from "@/legacy/to-port/api/v2/metrics";

interface MetricChartDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  metric: AllowedMetric;
  title: string;
}

interface ChartDataPoint {
  date: string;
  formattedDate: string;
  value?: number;
  uniqueVoters?: number;
  uniqueSharers?: number;
  percentage?: number;
}

const DURATION_OPTIONS = [
  { value: "7", label: "7 Days" },
  { value: "30", label: "30 Days" },
  { value: "90", label: "90 Days" },
] as const;

export function MetricChartDialog({
  open,
  onOpenChange,
  metric,
  title,
}: MetricChartDialogProps) {
  const [activeTab, setActiveTab] = useState<"cumulative" | "daily">("cumulative");
  const [duration, setDuration] = useState<string>("7");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chartData, setChartData] = useState<{
    daily: ChartDataPoint[];
    cumulative: ChartDataPoint[];
  } | null>(null);

  useEffect(() => {
    if (open) {
      fetchChartData();
    }
  }, [open, metric, duration]);

  const fetchChartData = async () => {
    try {
      setLoading(true);
      setError(null);

      const resp = await fetch(
        `/api/v2/metrics?duration=${duration}&metrics=${metric}&timeseries=daily,cumulative`,
        { headers: { "cache-control": "no-cache" } }
      );

      if (!resp.ok) {
        throw new Error(`Request failed (${resp.status})`);
      }

      const json = await resp.json();
      if (json?.success && json?.data) {
        const data = json.data[metric];
        
        // Handle voter sharing metric differently
        if (metric === "voterSharing") {
          // Daily: Calculate percentage per day
          const daily = (data.daily || []).map((item: DailyVoterSharing) => {
            const voters = Number(item.uniqueVoters) || 0;
            const sharers = Number(item.uniqueSharers) || 0;
            const percentage = voters > 0 ? (sharers / voters) * 100 : 0;
            return {
              date: item.date,
              formattedDate: new Date(item.date).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              }),
              uniqueVoters: voters,
              uniqueSharers: sharers,
              percentage: Math.round(percentage * 100) / 100,
            };
          });

          // Cumulative: Calculate percentage from cumulative totals at each point
          // Note: Cumulative values are sums of daily unique counts from buildCumulative
          const cumulative = (data.cumulative || []).map((item: DailyVoterSharing) => {
            const voters = Number(item.uniqueVoters) || 0;
            const sharers = Number(item.uniqueSharers) || 0;
            // Calculate percentage from cumulative totals
            const percentage = voters > 0 ? (sharers / voters) * 100 : 0;
            return {
              date: item.date,
              formattedDate: new Date(item.date).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              }),
              uniqueVoters: voters,
              uniqueSharers: sharers,
              percentage: Math.round(percentage * 100) / 100,
            };
          });

          setChartData({ daily, cumulative });
        } else {
          // Handle single metric
          const daily = (data.daily || []).map((item: DailyValue) => ({
            date: item.date,
            formattedDate: new Date(item.date).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            }),
            value: item.value,
          }));

          const cumulative = (data.cumulative || []).map((item: DailyValue) => ({
            date: item.date,
            formattedDate: new Date(item.date).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            }),
            value: item.value,
          }));

          setChartData({ daily, cumulative });
        }
      } else {
        setError(json?.error || "Failed to load chart data");
      }
    } catch (e) {
      setError("Failed to fetch chart data");
      console.error("Error fetching chart data:", e);
    } finally {
      setLoading(false);
    }
  };

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0]?.payload;
      return (
        <div className="custom-tooltip bg-background border rounded-md p-3 shadow-md">
          <p className="font-medium mb-2">{data?.formattedDate}</p>
          {metric === "voterSharing" ? (
            <div className="space-y-1">
              <p className="text-primary">
                <span className="font-semibold">Voters:</span> {data?.uniqueVoters?.toLocaleString() ?? 0}
              </p>
              <p className="text-secondary">
                <span className="font-semibold">Sharers:</span> {data?.uniqueSharers?.toLocaleString() ?? 0}
              </p>
              <p className="text-primary">
                <span className="font-semibold">Percentage:</span> {data?.percentage?.toFixed(1) ?? "0.0"}%
              </p>
            </div>
          ) : (
            <p className="text-primary">
              <span className="font-semibold">Value:</span> {payload[0]?.value.toLocaleString()}
            </p>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto custom-scrollbar">
        <DialogHeader>
          <DialogTitle className="text-2xl">{title}</DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="mt-2 space-y-4">
            <div className="flex items-center justify-between gap-4 mb-3">
              <div className="flex gap-2">
                <Skeleton className="h-10 w-24" />
                <Skeleton className="h-10 w-24" />
              </div>
              <Skeleton className="h-10 w-[140px]" />
            </div>
            <Skeleton className="h-96 w-full" />
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-80 text-red-500">
            {error}
          </div>
        ) : chartData ? (
          <div className="mt-2">
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "cumulative" | "daily")} className="w-full">
              <div className="flex items-center justify-between gap-4 mb-3">
                <TabsList className="w-full sm:w-auto">
                  <TabsTrigger value="cumulative" className="flex-1 sm:flex-none">Cumulative</TabsTrigger>
                  <TabsTrigger value="daily" className="flex-1 sm:flex-none">Daily</TabsTrigger>
                </TabsList>
                <Select value={duration} onValueChange={setDuration}>
                  <SelectTrigger className="w-[140px]">
                    <SelectValue placeholder="Select duration" />
                  </SelectTrigger>
                  <SelectContent>
                    {DURATION_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

            <TabsContent value="cumulative" className="h-96 mt-2">
              <ResponsiveContainer width="100%" height="100%">
                {metric === "voterSharing" ? (
                  <AreaChart
                    data={chartData.cumulative}
                    margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#444" opacity={0.1} />
                    <XAxis
                      dataKey="formattedDate"
                      tick={{ fontSize: 12 }}
                      tickMargin={10}
                      tickFormatter={(value, index) => (index % 5 === 0 ? value : "")}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="uniqueVoters"
                      stroke="hsl(var(--primary))"
                      fill="hsl(var(--primary) / 0.2)"
                      name="Voters"
                    />
                    <Area
                      type="monotone"
                      dataKey="uniqueSharers"
                      stroke="hsl(var(--secondary))"
                      fill="hsl(var(--secondary) / 0.2)"
                      name="Sharers"
                    />
                  </AreaChart>
                ) : (
                  <AreaChart
                    data={chartData.cumulative}
                    margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#444" opacity={0.1} />
                    <XAxis
                      dataKey="formattedDate"
                      tick={{ fontSize: 12 }}
                      tickMargin={10}
                      tickFormatter={(value, index) => (index % 5 === 0 ? value : "")}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="hsl(var(--primary))"
                      fill="hsl(var(--primary) / 0.2)"
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </TabsContent>

            <TabsContent value="daily" className="h-96 mt-2">
              <ResponsiveContainer width="100%" height="100%">
                {metric === "voterSharing" ? (
                  <BarChart
                    data={chartData.daily}
                    margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#444" opacity={0.1} />
                    <XAxis
                      dataKey="formattedDate"
                      tick={{ fontSize: 12 }}
                      tickMargin={10}
                      tickFormatter={(value, index) => (index % 5 === 0 ? value : "")}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="uniqueVoters"
                      fill="hsl(var(--primary))"
                      radius={[4, 4, 0, 0]}
                      name="Voters"
                    />
                    <Bar
                      dataKey="uniqueSharers"
                      fill="hsl(var(--secondary))"
                      radius={[4, 4, 0, 0]}
                      name="Sharers"
                    />
                  </BarChart>
                ) : (
                  <BarChart
                    data={chartData.daily}
                    margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#444" opacity={0.1} />
                    <XAxis
                      dataKey="formattedDate"
                      tick={{ fontSize: 12 }}
                      tickMargin={10}
                      tickFormatter={(value, index) => (index % 5 === 0 ? value : "")}
                    />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="value"
                      fill="hsl(var(--primary))"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </TabsContent>
          </Tabs>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

