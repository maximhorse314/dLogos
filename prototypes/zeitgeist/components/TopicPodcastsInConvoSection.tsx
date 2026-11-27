"use client";

import React from "react";
import Link from "next/link";
import { Headphones } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { TopicData, TopicPodcastInConvo } from "./types";

/** Local gradient frame (mirrors TopicVotesSection's fix) so the cover cell
 *  never collapses to alt text when the image needs a moment to load. */
function PodcastCoverFrame({ children, sizeClass = "h-14 w-14" }: { children: React.ReactNode; sizeClass?: string }) {
  return (
    <div
      className={`${sizeClass} flex-shrink-0 rounded-xl p-[2px] shadow-lg shadow-dld-violet/10`}
      style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
    >
      <div className="h-full w-full rounded-[10px] bg-white p-[3px] dark:bg-[#090909]">{children}</div>
    </div>
  );
}

interface TopicPodcastsInConvoSectionProps {
  data: TopicData;
}

function PodcastInConvoCard({ podcast }: { podcast: TopicPodcastInConvo }) {
  const url = podcast.slug ? `/podcasts/${podcast.slug}` : undefined;
  return (
    <Card className="w-[300px] flex-shrink-0 border border-gray-200 transition hover:border-dld-violet/40 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:hover:shadow-none">
      <CardContent className="flex h-full flex-col p-4">
        <div className="flex items-center gap-3">
          <PodcastCoverFrame>
            {url ? (
              <Link href={url} className="block h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={podcast.image} alt={podcast.name} className="h-full w-full rounded-[8px] object-cover" />
              </Link>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={podcast.image} alt={podcast.name} className="h-full w-full rounded-[8px] object-cover" />
            )}
          </PodcastCoverFrame>
          <div className="min-w-0 flex-1">
            {url ? (
              <Link href={url}>
                <h3 className="line-clamp-2 text-sm font-semibold text-neutral-900 hover:text-dld-violet dark:text-white">
                  {podcast.name}
                </h3>
              </Link>
            ) : (
              <h3 className="line-clamp-2 text-sm font-semibold text-neutral-900 dark:text-white">{podcast.name}</h3>
            )}
            <p className="mt-0.5 truncate text-xs text-neutral-500">{podcast.host}</p>
          </div>
        </div>

        {podcast.recentEpisodeTitle && (
          <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/40 dark:text-neutral-300">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-violet-600 dark:text-violet-300">
              <Headphones className="h-3 w-3" />
              Recent episode
            </div>
            <div className="mt-1 line-clamp-2 leading-snug">{podcast.recentEpisodeTitle}</div>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-500">
          <span className="rounded-full bg-violet-400/15 px-2 py-0.5 font-semibold text-violet-700 dark:text-violet-300">
            {podcast.episodesOnTopicCount} eps on topic
          </span>
          <span>{podcast.lastEpisodeLabel}</span>
        </div>
      </CardContent>
    </Card>
  );
}

export function TopicPodcastsInConvoSection({ data }: TopicPodcastsInConvoSectionProps) {
  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        In the conversation · Podcasts
      </div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        Shows already covering it.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Recent episodes that hit this topic. Click through to see who they had on.
      </p>

      <div className="mt-5 flex gap-4 overflow-x-auto pb-2">
        {data.podcastsInConvo.map((p) => (
          <PodcastInConvoCard key={p.id} podcast={p} />
        ))}
      </div>
    </section>
  );
}
