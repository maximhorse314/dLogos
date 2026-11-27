"use client";

import React from "react";
import type { ConversationData, ConversationVideo } from "./types";
import { SectionShell } from "./SectionShell";

interface FeaturedVideosSectionProps {
  data: ConversationData;
}

function VideoCard({ video }: { video: ConversationVideo }) {
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="aspect-video w-full">
        <iframe
          src={`https://www.youtube.com/embed/${video.youtubeId}`}
          title={video.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          className="h-full w-full"
        />
      </div>
      <div className="p-4">
        <h3 className="line-clamp-2 text-sm font-semibold text-gray-900 dark:text-white">
          {video.title}
        </h3>
        <p className="font-dm-sans mt-1 text-xs text-gray-500">{video.meta}</p>
      </div>
    </div>
  );
}

export function FeaturedVideosSection({ data }: FeaturedVideosSectionProps) {
  if (data.videos.length === 0) return null;
  return (
    <SectionShell
      id="videos"
      kicker="Watch"
      title="Featured Videos"
      subtitle="Each side, solo. The closest thing to this conversation that exists today."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {data.videos.map((v) => (
          <VideoCard key={v.id} video={v} />
        ))}
      </div>
    </SectionShell>
  );
}
