"use client";

import useSWR from "swr";
import type { V3Nominee } from "../types";
import { getHighResTwitterAvatar, generateDisplayName } from "@/utils/utils";

import Image from "next/image";
const fetcher = (url: string) => fetch(url).then(r => r.json());

interface SpeakerCarouselProps {
  /** Pre-loaded nominees — used if available, otherwise fetches from API */
  nominees: V3Nominee[];
  /** Podcast ID for self-fetching when nominees are empty */
  podcastId?: string;
  selectedXHandle?: string | null;
  onSelect: (nominee: V3Nominee) => void;
}

function getInitials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export default function SpeakerCarousel({
  nominees,
  podcastId,
  selectedXHandle,
  onSelect,
}: SpeakerCarouselProps) {
  // Self-fetch if no nominees provided
  const shouldFetch = nominees.length === 0 && !!podcastId;
  const { data } = useSWR(
    shouldFetch ? `/api/v2/podcasts/${podcastId}/nominations?limit=4&sort_by=votes&include_nominee=true` : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  const fetchedNominees: V3Nominee[] = (data?.data?.nominations || []).map((n: any) => ({
    rank: 0,
    name: generateDisplayName(n.nominee) || n.x_handle,
    xHandle: n.x_handle,
    image: n.nominee?.image_url || "",
    field: "",
    voteCount: n.votes_count || 0,
    topicCount: 0,
    trendDirection: "stable" as const,
    trendDelta: 0,
  }));

  const allNominees = nominees.length > 0 ? nominees : fetchedNominees;
  const displayNominees = allNominees.slice(0, 4);

  // Show skeleton while fetching
  if (shouldFetch && !data) {
    return (
      <div>
        <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
          Trending nominations
        </p>
        <div className="flex gap-3 pb-1">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="flex flex-col items-center gap-1 flex-shrink-0 animate-pulse">
              <div className="w-11 h-11 rounded-full bg-gray-200 dark:bg-gray-800" />
              <div className="w-10 h-2 rounded bg-gray-200 dark:bg-gray-800 mt-1" />
              <div className="w-6 h-2 rounded bg-gray-200 dark:bg-gray-800" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (displayNominees.length === 0) return null;

  return (
    <div>
      <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
        Trending nominations
      </p>
      <div className="flex gap-3 overflow-x-auto scrollbar-hide pb-1 -mx-1 px-1">
        {displayNominees.map((nominee) => {
          const isSelected = nominee.xHandle === selectedXHandle;
          const avatarUrl = nominee.image
            ? getHighResTwitterAvatar(nominee.image)
            : null;

          return (
            <button
              key={nominee.xHandle}
              className="flex flex-col items-center gap-1 flex-shrink-0"
              onClick={() => onSelect(nominee)}
            >
              {/* Avatar */}
              {isSelected ? (
                <div className="w-11 h-11 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                  <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[1px] overflow-hidden">
                    {avatarUrl ? (
                      <Image
                        src={avatarUrl}
                        alt={nominee.name}
                        width={44}
                        height={44}
                        sizes="44px"
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
                        <span className="text-dld-goldInk text-[10px] font-bold">
                          {getInitials(nominee.name)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="w-11 h-11 rounded-full border-2 border-gray-200 dark:border-dld-white/10 overflow-hidden transition-all">
                  {avatarUrl ? (
                    <Image
                      src={avatarUrl}
                      alt={nominee.name}
                      width={44}
                      height={44}
                      sizes="44px"
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
                      <span className="text-dld-goldInk text-[10px] font-bold">
                        {getInitials(nominee.name)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Name */}
              <span
                className={`text-[11px] max-w-[56px] truncate text-center ${
                  isSelected
                    ? "text-gray-900 dark:text-white"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {nominee.name}
              </span>

              {/* Vote count */}
              <span className="text-[11px] text-dld-goldInk">
                {nominee.voteCount}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
