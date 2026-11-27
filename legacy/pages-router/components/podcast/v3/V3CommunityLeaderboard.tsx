"use client";

import React from "react";
import { Medal, Share2 } from "lucide-react";
import type { V3Contributor } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

const BADGE_STYLES: Record<string, { ring: string; text: string; icon: string }> = {
  gold: { ring: "from-dld-gold1 via-dld-gold2 to-dld-gold3", text: "text-dld-goldInk", icon: "text-dld-goldInk" },
  silver: { ring: "from-gray-300 via-gray-200 to-gray-400", text: "text-gray-300", icon: "text-gray-300" },
  bronze: { ring: "from-amber-700 via-amber-600 to-amber-800", text: "text-amber-500", icon: "text-amber-600" },
};

interface V3CommunityLeaderboardProps {
  contributors: V3Contributor[];
  onShare?: (context: ShareContext) => void;
  titleOverride?: string;
  subtitleOverride?: string | null;
}

export function V3CommunityLeaderboard({ contributors, onShare, titleOverride, subtitleOverride }: V3CommunityLeaderboardProps) {
  return (
    <V3SectionHeader title={titleOverride ?? "Featured Fans"} subtitle={subtitleOverride ?? "Most active asking questions, suggesting guests, and sharing"}>
      {/* Desktop table */}
      <div className="hidden sm:block rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden dark:backdrop-blur-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 dark:bg-dld-white/[0.02] border-b border-gray-100 dark:border-dld-white/5">
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12">#</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Supporter</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Points</th>
              <th className="px-4 py-3 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
            {contributors.map((c) => (
              <tr key={c.rank} className="hover:bg-gray-50 dark:hover:bg-dld-white/[0.02] transition-colors">
                <td className="px-4 py-3">
                  {c.badge ? (
                    <Medal className={`w-5 h-5 ${BADGE_STYLES[c.badge]?.icon || "text-gray-500"}`} />
                  ) : (
                    <span className="text-sm font-medium text-gray-500">{c.rank}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <HexagonVoterAvatar alt={c.user.name} initials={c.user.name.charAt(0)} size="sm" />
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{c.user.name}</p>
                      <p className="text-xs text-gray-500">{c.user.handle}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-sm font-bold text-dld-violet">{c.points.toLocaleString()}</span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => onShare?.({ type: "contributor", name: c.user.name, handle: c.user.handle, points: c.points, rank: c.rank, badge: c.badge })}
                    className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                    title="Share"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-2">
        {contributors.map((c) => (
          <div key={c.rank} className="flex items-center gap-3 p-3 rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none">
            {c.badge ? (
              <Medal className={`w-5 h-5 flex-shrink-0 ${BADGE_STYLES[c.badge]?.icon || "text-gray-500"}`} />
            ) : (
              <span className="text-sm font-bold text-gray-400 dark:text-gray-600 w-5 text-center flex-shrink-0">{c.rank}</span>
            )}
            <HexagonVoterAvatar alt={c.user.name} initials={c.user.name.charAt(0)} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{c.user.name}</p>
            </div>
            <span className="text-sm font-bold text-dld-violet mr-2">{c.points.toLocaleString()}</span>
            <button
              onClick={() => onShare?.({ type: "contributor", name: c.user.name, handle: c.user.handle, points: c.points, rank: c.rank, badge: c.badge })}
              className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5 flex-shrink-0"
              title="Share"
            >
              <Share2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </V3SectionHeader>
  );
}
