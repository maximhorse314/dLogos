"use client";

import React from "react";
import { Target, CheckCircle2, Eye, Star, Trophy } from "lucide-react";
import { cn } from "@/utils/utils";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/atoms/typography/Text";
import type { SignalMilestone } from "./types";

interface SignalMilestoneProgressProps {
  milestone: SignalMilestone;
  className?: string;
}

const MILESTONES = [
  { threshold: 100, label: "Host notified", icon: Eye },
  { threshold: 500, label: "Featured on podcast page", icon: Star },
  { threshold: 1000, label: "Priority consideration", icon: Trophy },
];

export function SignalMilestoneProgress({
  milestone,
  className,
}: SignalMilestoneProgressProps) {
  const progressPercent = Math.min(
    (milestone.current / milestone.goal) * 100,
    100
  );
  const remaining = milestone.goal - milestone.current;

  // Find current milestone status
  const currentMilestoneIndex = MILESTONES.findIndex(
    (m) => milestone.current < m.threshold
  );
  const completedMilestones = MILESTONES.filter(
    (m) => milestone.current >= m.threshold
  );

  return (
    <section
      className={cn(
        "p-6 rounded-2xl",
        "bg-gradient-to-br from-purple-50 to-purple-100/50",
        "dark:from-purple-900/20 dark:to-purple-800/10",
        "border border-purple-200/50 dark:border-purple-800/30",
        className
      )}
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
              <Target className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <Text className="text-gray-900 dark:text-white font-bold text-lg">
                Community Progress
              </Text>
              <Text className="text-gray-600 dark:text-gray-400 text-sm">
                {milestone.current.toLocaleString()} of{" "}
                {milestone.goal.toLocaleString()} endorsements
              </Text>
            </div>
          </div>

          {/* Host Seen Badge */}
          {milestone.hostSeen && (
            <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              Host has seen
            </Badge>
          )}
        </div>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="relative h-4 bg-purple-100 dark:bg-purple-900/30 rounded-full overflow-hidden">
            {/* Animated Progress Fill */}
            <div
              className={cn(
                "absolute inset-y-0 left-0 rounded-full",
                "bg-gradient-to-r from-purple-500 via-purple-600 to-purple-500",
                "transition-all duration-1000 ease-out"
              )}
              style={{ width: `${progressPercent}%` }}
            >
              {/* Animated Glow */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shimmer" />
            </div>

            {/* Milestone Markers */}
            {MILESTONES.map((m) => {
              const position = (m.threshold / milestone.goal) * 100;
              const isCompleted = milestone.current >= m.threshold;
              if (position > 100) return null;
              return (
                <div
                  key={m.threshold}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
                  style={{ left: `${position}%` }}
                >
                  <div
                    className={cn(
                      "w-3 h-3 rounded-full border-2",
                      isCompleted
                        ? "bg-purple-600 border-purple-600"
                        : "bg-white dark:bg-gray-800 border-purple-300 dark:border-purple-700"
                    )}
                  />
                </div>
              );
            })}
          </div>

          {/* Milestone Labels */}
          <div className="relative h-6">
            {MILESTONES.map((m) => {
              const position = (m.threshold / milestone.goal) * 100;
              const isCompleted = milestone.current >= m.threshold;
              if (position > 100) return null;
              return (
                <div
                  key={m.threshold}
                  className="absolute -translate-x-1/2 text-center"
                  style={{ left: `${position}%` }}
                >
                  <Text
                    className={cn(
                      "text-xs whitespace-nowrap",
                      isCompleted
                        ? "text-purple-600 dark:text-purple-400 font-medium"
                        : "text-gray-400 dark:text-gray-500"
                    )}
                  >
                    {m.threshold.toLocaleString()}
                  </Text>
                </div>
              );
            })}
          </div>
        </div>

        {/* Completed Milestones */}
        {completedMilestones.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {completedMilestones.map((m) => {
              const Icon = m.icon;
              return (
                <Badge
                  key={m.threshold}
                  variant="outline"
                  className="bg-white/50 dark:bg-gray-800/50 border-purple-200 dark:border-purple-800"
                >
                  <CheckCircle2 className="w-3 h-3 mr-1 text-green-500" />
                  <Icon className="w-3 h-3 mr-1 text-purple-500" />
                  {m.label}
                </Badge>
              );
            })}
          </div>
        )}

        {/* Next Milestone Message */}
        {remaining > 0 && (
          <div className="flex items-center justify-between pt-2 border-t border-purple-200/50 dark:border-purple-800/30">
            <Text className="text-gray-600 dark:text-gray-400 text-sm">
              <span className="font-semibold text-purple-600 dark:text-purple-400">
                {remaining.toLocaleString()}
              </span>{" "}
              away from next milestone
            </Text>
            <Text className="text-purple-600 dark:text-purple-400 text-sm font-medium">
              {milestone.milestoneMessage}
            </Text>
          </div>
        )}
      </div>

      {/* Shimmer animation styles */}
      <style jsx>{`
        @keyframes shimmer {
          0% {
            transform: translateX(-100%);
          }
          100% {
            transform: translateX(100%);
          }
        }
        .animate-shimmer {
          animation: shimmer 2s infinite;
        }
      `}</style>
    </section>
  );
}

export default SignalMilestoneProgress;
