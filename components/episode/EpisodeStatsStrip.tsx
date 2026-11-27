import React from "react";
import { Bookmark, MessageSquare, Star } from "lucide-react";
import { formatCount } from "@/utils/utils";
import type { EpisodeRatingSummary } from "@/interfaces/episode";

interface EpisodeStatsStripProps {
  stats: { favorites: number; watchlist: number; notes: number };
  rating: EpisodeRatingSummary;
}

function Stat({
  icon,
  value,
  label,
  accent,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  accent: string;
}) {
  return (
    <span
      aria-label={label}
      title={label}
      className="flex items-center gap-1.5 text-sm font-semibold text-gray-600 dark:text-gray-300"
    >
      <span className={accent}>{icon}</span>
      {value}
    </span>
  );
}

/**
 * Social-proof strip under the episode artwork — favorites, listen-later,
 * rating, and notes at a glance. Favorites always shows (even at 0, it's the
 * invitation); the rest appear once they have signal.
 */
export function EpisodeStatsStrip({ stats, rating }: EpisodeStatsStripProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Stat
        icon={<Star className="h-4 w-4" fill="currentColor" />}
        value={formatCount(stats.favorites)}
        label={`Favorited by ${stats.favorites.toLocaleString("en-US")} fans`}
        accent="text-dld-goldInk"
      />
      {stats.watchlist > 0 && (
        <Stat
          icon={<Bookmark className="h-4 w-4" fill="currentColor" />}
          value={formatCount(stats.watchlist)}
          label={`On ${stats.watchlist.toLocaleString("en-US")} listen-later lists`}
          accent="text-dld-violet"
        />
      )}
      {rating.average !== null && rating.count > 0 && (
        <Stat
          icon={<Star className="h-4 w-4" fill="currentColor" />}
          value={String(rating.average)}
          label={`Rated ${rating.average} by ${rating.count.toLocaleString("en-US")} fans`}
          accent="text-dld-goldInk"
        />
      )}
      {stats.notes > 0 && (
        <Stat
          icon={<MessageSquare className="h-4 w-4" fill="currentColor" />}
          value={formatCount(stats.notes)}
          label={`${stats.notes.toLocaleString("en-US")} fan notes`}
          accent="text-teal-400"
        />
      )}
    </div>
  );
}
