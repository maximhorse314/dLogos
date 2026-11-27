"use client";

import React from "react";
import { useTheme } from "next-themes";
import {
  PieChart, Pie, Cell,
  AreaChart, Area,
  BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import type { V3InsightChart } from "./types";
import { V3SectionHeader } from "./V3SectionHeader";

const CHART_COLORS = ["#826BFF", "#FFCC5F", "#06b6d4", "#10b981", "#f43f5e"];

function useChartTheme() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  return {
    tooltipStyle: {
      backgroundColor: isDark ? "#111" : "#fff",
      border: isDark ? "1px solid rgba(255,255,255,0.1)" : "1px solid #e5e7eb",
      borderRadius: "8px",
      fontSize: "12px",
    },
    itemStyle: { color: isDark ? "#d1d5db" : "#374151" },
    gridStroke: isDark ? "rgba(255,255,255,0.05)" : "#e5e7eb",
    tickFill: "#6b7280",
    legendColor: isDark ? "#9ca3af" : "#6b7280",
  };
}

function ContentSpreadChart({ chart }: { chart: V3InsightChart }) {
  const theme = useChartTheme();
  return (
    <div className="rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none p-4">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{chart.title}</h3>
      <p className="text-xs text-gray-500 mb-4">{chart.description}</p>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={chart.data}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            outerRadius={70}
            innerRadius={35}
            strokeWidth={0}
          >
            {chart.data.map((_, i) => (
              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip contentStyle={theme.tooltipStyle} itemStyle={theme.itemStyle} />
          <Legend
            wrapperStyle={{ fontSize: "11px" }}
            formatter={(value) => <span style={{ color: theme.legendColor }}>{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function FanParticipationChart({ chart }: { chart: V3InsightChart }) {
  const theme = useChartTheme();
  return (
    <div className="rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none p-4">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{chart.title}</h3>
      <p className="text-xs text-gray-500 mb-4">{chart.description}</p>
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={chart.data}>
          <defs>
            <linearGradient id="fanGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#826BFF" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#826BFF" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={theme.gridStroke} />
          <XAxis dataKey="label" tick={{ fill: theme.tickFill, fontSize: 11 }} axisLine={{ stroke: theme.gridStroke }} />
          <YAxis tick={{ fill: theme.tickFill, fontSize: 11 }} axisLine={{ stroke: theme.gridStroke }} />
          <Tooltip contentStyle={theme.tooltipStyle} itemStyle={theme.itemStyle} />
          <Area type="monotone" dataKey="value" stroke="#826BFF" fill="url(#fanGradient)" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function TopicEvolutionChart({ chart }: { chart: V3InsightChart }) {
  const theme = useChartTheme();
  // Group by label (month) for stacked bar
  const months = Array.from(new Set(chart.data.map((d) => d.label)));
  const categories = Array.from(new Set(chart.data.map((d) => d.category).filter(Boolean))) as string[];
  const grouped = months.map((month) => {
    const row: Record<string, string | number> = { label: month };
    categories.forEach((cat) => {
      const item = chart.data.find((d) => d.label === month && d.category === cat);
      row[cat] = item?.value || 0;
    });
    return row;
  });

  return (
    <div className="rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none p-4">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{chart.title}</h3>
      <p className="text-xs text-gray-500 mb-4">{chart.description}</p>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={grouped}>
          <CartesianGrid strokeDasharray="3 3" stroke={theme.gridStroke} />
          <XAxis dataKey="label" tick={{ fill: theme.tickFill, fontSize: 11 }} axisLine={{ stroke: theme.gridStroke }} />
          <YAxis tick={{ fill: theme.tickFill, fontSize: 11 }} axisLine={{ stroke: theme.gridStroke }} />
          <Tooltip contentStyle={theme.tooltipStyle} itemStyle={theme.itemStyle} />
          <Legend
            wrapperStyle={{ fontSize: "11px" }}
            formatter={(value) => <span style={{ color: theme.legendColor }}>{value}</span>}
          />
          {categories.map((cat, i) => (
            <Bar key={cat} dataKey={cat} stackId="a" fill={CHART_COLORS[i % CHART_COLORS.length]} radius={i === categories.length - 1 ? [2, 2, 0, 0] : [0, 0, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface V3DataInsightsProps {
  contentSpread: V3InsightChart;
  fanParticipation: V3InsightChart;
  topicEvolution: V3InsightChart;
}

export function V3DataInsights({ contentSpread, fanParticipation, topicEvolution }: V3DataInsightsProps) {
  return (
    <V3SectionHeader title="Data Insights">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <ContentSpreadChart chart={contentSpread} />
        <FanParticipationChart chart={fanParticipation} />
        <TopicEvolutionChart chart={topicEvolution} />
      </div>
    </V3SectionHeader>
  );
}
