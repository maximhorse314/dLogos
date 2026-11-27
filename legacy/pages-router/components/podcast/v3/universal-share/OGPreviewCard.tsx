import type { Podcast } from "@/interfaces/podcast";
import { PodcastGradientBorder } from "@/components/v3/V3Primitives";

import Image from "next/image";
interface OGPreviewCardProps {
  podcast: Podcast;
  totalVotes?: number;
  totalTopics?: number;
}

export default function OGPreviewCard({ podcast, totalVotes, totalTopics }: OGPreviewCardProps) {
  return (
    <div>
      {/* Dark gradient hero area */}
      <div
        className="relative overflow-hidden"
        style={{ background: "linear-gradient(135deg, #1a0f2e, #0e0a1a, #150d22)" }}
      >
        {/* Decorative radial glows */}
        <div
          className="absolute -top-10 -right-10 w-40 h-40 rounded-full opacity-20"
          style={{ background: "radial-gradient(circle, #7c3aed, transparent)" }}
        />
        <div
          className="absolute -bottom-10 -left-10 w-40 h-40 rounded-full opacity-15"
          style={{ background: "radial-gradient(circle, #d4a017, transparent)" }}
        />

        {/* Content row */}
        <div className="relative flex items-center gap-3 p-4">
          {/* Podcast artwork */}
          <PodcastGradientBorder className="w-16 h-16">
            <Image
              src={podcast.image_url || ""}
              alt={podcast.name}
              width={64}
              height={64}
              sizes="64px"
              className="w-full h-full object-cover rounded-[8px]"
            />
          </PodcastGradientBorder>

          {/* Text column */}
          <div className="flex-1 min-w-0">
            <p className="font-author font-bold text-white text-sm truncate">
              {podcast.name}
            </p>
            <p className="text-dld-violet text-[11px] mt-1">
              Help shape the next episode
            </p>
            <div className="flex gap-3 mt-2">
              <span className="text-[10px] text-gray-400 flex items-center gap-1">
                <span className="text-dld-goldInk">{"\u2605"}</span> {totalVotes || "\u2014"} votes
              </span>
              <span className="text-[10px] text-gray-400 flex items-center gap-1">
                <span className="text-teal-400">{"\u25B2"}</span> {totalTopics || "\u2014"} topics
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* URL bar */}
      <div className="px-3 py-2 border-t border-gray-200 dark:border-dld-white/10 text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
        <span>{"\uD83D\uDD17"}</span> dlogos.xyz
      </div>
    </div>
  );
}
