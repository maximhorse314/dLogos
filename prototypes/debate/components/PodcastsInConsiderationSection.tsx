"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Megaphone, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { DebateData, PodcastInConsideration } from "./types";
import { CallOnHostModal } from "./CallOnHostModal";

interface PodcastsInConsiderationSectionProps {
  data: DebateData;
}

function PodcastCard({
  podcast,
  onCallOnHost,
}: {
  podcast: PodcastInConsideration;
  onCallOnHost: (podcast: PodcastInConsideration) => void;
}) {
  const podcastUrl = podcast.slug ? `/podcasts/${podcast.slug}` : undefined;

  return (
    <Card className="relative w-[280px] flex-shrink-0 border border-gray-200 transition-all duration-300 hover:border-dld-violet/30 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm dark:hover:shadow-none">
      <CardContent className="flex h-full flex-col p-4">
        <div className="mb-3 flex items-center gap-3">
          <div
            className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg p-[2px]"
            style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
          >
            {podcastUrl ? (
              <Link href={podcastUrl} className="block h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={podcast.image}
                  alt={podcast.name}
                  className="h-full w-full rounded-[6px] object-cover"
                />
              </Link>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={podcast.image}
                alt={podcast.name}
                className="h-full w-full rounded-[6px] object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            {podcastUrl ? (
              <Link href={podcastUrl}>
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

        <div className="mb-3 text-xs text-neutral-600 dark:text-neutral-400">
          <span className="truncate">{podcast.listenersText}</span>
        </div>

        <button
          type="button"
          onClick={() => onCallOnHost(podcast)}
          className="mt-auto flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-400/30 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 dark:bg-neutral-950 dark:text-violet-300 dark:hover:bg-violet-400/10"
        >
          <Megaphone className="h-3.5 w-3.5" />
          Call on {podcast.host.split(" ")[0]}
        </button>
        <div className="mt-1.5 text-center text-[10px] text-neutral-500">
          {podcast.callingCount.toLocaleString()} calling
        </div>
      </CardContent>
    </Card>
  );
}

export function PodcastsInConsiderationSection({ data }: PodcastsInConsiderationSectionProps) {
  const [target, setTarget] = useState<PodcastInConsideration | null>(null);

  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">Podcasts in consideration</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        Where should this debate happen?
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        The first host to accept becomes the judge. Call on the one you want.
      </p>

      <div className="mt-5 flex gap-4 overflow-x-auto pb-2">
        {data.podcastsInConsideration.map((p) => (
          <PodcastCard key={p.id} podcast={p} onCallOnHost={setTarget} />
        ))}
        <div className="flex w-[280px] flex-shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-neutral-300 bg-neutral-50 p-6 text-center dark:border-neutral-800 dark:bg-neutral-950/40">
          <div className="flex aspect-square w-16 items-center justify-center rounded-lg border-2 border-dashed border-neutral-300 text-neutral-500 dark:border-neutral-700 dark:text-neutral-600">
            <Plus className="h-5 w-5" />
          </div>
          <div className="mt-3 text-sm font-semibold text-neutral-600 dark:text-neutral-500">Suggest a podcast</div>
        </div>
      </div>

      <CallOnHostModal
        data={data}
        podcast={target}
        open={target !== null}
        onClose={() => setTarget(null)}
      />
    </section>
  );
}
