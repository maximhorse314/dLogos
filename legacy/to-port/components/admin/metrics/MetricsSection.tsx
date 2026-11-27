/**
 * MetricsSection
 *
 * Tab shell for the admin Metrics view. Owns the duration selector and composes
 * five panels: CoreCards (PostHog counts), PledgeCards (canonical DB totals),
 * NominationsTakingOff (DB momentum), ConversionFunnel, and AcquisitionPanel.
 * CoreCards/Funnel/Acquisition share one SWR key
 * (`usePostHogMetrics(duration)`), so they issue a single request; pledge totals
 * use one parallel admin-gated aggregate read, and Nominations fetches per mode.
 */
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CoreCards } from "@/legacy/to-port/components/admin/metrics/CoreCards";
import { PledgeCards } from "@/legacy/to-port/components/admin/metrics/PledgeCards";
import { NominationsTakingOff } from "@/legacy/to-port/components/admin/metrics/NominationsTakingOff";
import { ConversionFunnel } from "@/legacy/to-port/components/admin/metrics/ConversionFunnel";
import { AcquisitionPanel } from "@/legacy/to-port/components/admin/metrics/AcquisitionPanel";

const DURATION_OPTIONS = [
  { value: 1, label: "1 Day" },
  { value: 7, label: "7 Days" },
  { value: 30, label: "30 Days" },
];

const titleMap: Record<number, string> = {
  1: "Today",
  7: "This Week",
  30: "This Month",
};

export default function MetricsSection() {
  const [duration, setDuration] = useState(7);

  return (
    <TooltipProvider>
      <div className="space-y-10">
        {/* Header row: period title + duration selector */}
        <div className="flex items-center justify-between">
          <h2 className="text-3xl font-bold">{titleMap[duration]}</h2>
          <Select
            value={String(duration)}
            onValueChange={(value) => setDuration(Number(value))}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Select duration" />
            </SelectTrigger>
            <SelectContent>
              {DURATION_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Four count cards */}
        <CoreCards duration={duration} />

        {/* Canonical DB facts; both cards share one admin-gated aggregate read. */}
        <PledgeCards />

        {/* Headline: which nominations are taking off (DB momentum) */}
        <NominationsTakingOff days={duration} />

        {/* Visitor → vote → signup → share conversion */}
        <ConversionFunnel duration={duration} />

        {/* Traffic sources, referrers, daily traffic, top podcasts */}
        <AcquisitionPanel duration={duration} />
      </div>
    </TooltipProvider>
  );
}
