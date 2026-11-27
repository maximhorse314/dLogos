"use client";

import React from "react";
import { Trophy, Share2 } from "lucide-react";
import { useHottestSigners } from "@/hooks/useHottestSigners";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { V3SectionHeader } from "@/prototypes/v3-dwarkesh/components/V3SectionHeader";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";
import { mapSignerToChampion } from "./helpers";

interface ExploreCommunityChampionsProps {
  onShare?: (context: ShareContext) => void;
}

function RankMedal({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-gray-900 shadow-[0_0_8px_rgba(251,191,36,0.4)]">
        {rank}
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-gray-300 via-gray-200 to-gray-400 text-gray-900">
        {rank}
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-white">
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
      {rank}
    </span>
  );
}

function SkeletonTable() {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden animate-pulse">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-4 px-4 py-3 border-b last:border-b-0 border-gray-100 dark:border-dld-white/5"
        >
          <div className="w-7 h-7 rounded-full bg-gray-200 dark:bg-dld-white/5" />
          <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-dld-white/5" />
          <div className="flex-1 space-y-1.5">
            <div className="h-4 w-32 bg-gray-200 dark:bg-dld-white/5 rounded" />
            <div className="h-3 w-20 bg-gray-200 dark:bg-dld-white/5 rounded" />
          </div>
          <div className="h-4 w-12 bg-gray-200 dark:bg-dld-white/5 rounded" />
        </div>
      ))}
    </div>
  );
}

export function ExploreCommunityChampions({
  onShare,
}: ExploreCommunityChampionsProps) {
  const { signers, isLoading } = useHottestSigners({
    limit: 5,
    sortBy: "top",
    includeSigner: true,
  });

  const champions = signers.map((signer, i) =>
    mapSignerToChampion(signer, i + 1)
  );

  return (
    <V3SectionHeader
      title="Community Champions"
      subtitle="The fans shaping the conversation"
    >
      {isLoading ? (
        <SkeletonTable />
      ) : (
        <>
          {/* Desktop: Table view */}
          <div className="hidden sm:block rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 dark:bg-dld-white/[0.02] border-b border-gray-100 dark:border-dld-white/5">
                  <th className="text-left text-[11px] font-medium text-gray-500 uppercase tracking-wider px-4 py-3 w-12">
                    #
                  </th>
                  <th className="text-left text-[11px] font-medium text-gray-500 uppercase tracking-wider px-4 py-3">
                    Champion
                  </th>
                  <th className="text-right text-[11px] font-medium text-gray-500 uppercase tracking-wider px-4 py-3 w-28">
                    Votes
                  </th>
                  <th className="text-right text-[11px] font-medium text-gray-500 uppercase tracking-wider px-4 py-3 w-16">
                    {/* Share */}
                  </th>
                </tr>
              </thead>
              <tbody>
                {champions.map((champion) => (
                  <tr
                    key={champion.user.handle || champion.user.name}
                    className="border-b last:border-b-0 border-gray-100 dark:border-dld-white/5 hover:bg-gray-50 dark:hover:bg-dld-white/[0.02] transition-colors"
                  >
                    {/* Rank */}
                    <td className="px-4 py-3">
                      <RankMedal rank={champion.rank} />
                    </td>

                    {/* Champion info */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <HexagonVoterAvatar
                          src={champion.user.avatar || null}
                          alt={champion.user.name}
                          initials={champion.user.name.charAt(0)}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                            {champion.user.name}
                          </p>
                          {champion.user.handle && (
                            <p className="text-xs text-gray-500 truncate">
                              @{champion.user.handle.replace("@", "")}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Votes */}
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1 text-dld-gold2">
                        <Trophy className="w-3.5 h-3.5" />
                        <span className="text-sm font-semibold">
                          {champion.points.toLocaleString()}
                        </span>
                      </div>
                    </td>

                    {/* Share */}
                    <td className="px-4 py-3 text-right">
                      {onShare && (
                        <button
                          onClick={() =>
                            onShare({
                              type: "contributor",
                              name: champion.user.name,
                              handle: champion.user.handle,
                              points: champion.points,
                              rank: champion.rank,
                              badge: champion.badge,
                            })
                          }
                          className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                          title="Share"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: Stacked cards */}
          <div className="sm:hidden space-y-2">
            {champions.map((champion) => (
              <div
                key={champion.user.handle || champion.user.name}
                className="flex items-center gap-3 p-3 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10"
              >
                <RankMedal rank={champion.rank} />

                <HexagonVoterAvatar
                  src={champion.user.avatar || null}
                  alt={champion.user.name}
                  initials={champion.user.name.charAt(0)}
                  size="sm"
                />

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {champion.user.name}
                  </p>
                  {champion.user.handle && (
                    <p className="text-xs text-gray-500 truncate">
                      @{champion.user.handle.replace("@", "")}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  <div className="flex items-center gap-1 text-dld-gold2">
                    <Trophy className="w-3.5 h-3.5" />
                    <span className="text-xs font-semibold">
                      {champion.points.toLocaleString()}
                    </span>
                  </div>
                  {onShare && (
                    <button
                      onClick={() =>
                        onShare({
                          type: "contributor",
                          name: champion.user.name,
                          handle: champion.user.handle,
                          points: champion.points,
                          rank: champion.rank,
                          badge: champion.badge,
                        })
                      }
                      className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                      title="Share"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </V3SectionHeader>
  );
}
