"use client";

import React, { useMemo } from "react";
import { V3ActivityFeed } from "@/components/podcast/v3/V3ActivityFeed";
import type { V3Activity } from "@/components/podcast/v3/types";
import type { TopicData, TopicActivityHint } from "./types";

const TYPE_TO_FEED: Record<TopicActivityHint["type"], V3Activity["type"]> = {
  nomination: "vote",     // closest semantic — fan tagging a speaker
  vote: "vote",
  comment: "comment",
  episode_drop: "share",  // surface as a "share" chip (green)
  share: "share",
};

const VERB_OVERRIDES: Record<string, string> = {
  vote: "nominated",
  comment: "commented on",
  share: "covered",
};

interface TopicActivityStripProps {
  data: TopicData;
}

export function TopicActivityStrip({ data }: TopicActivityStripProps) {
  const activities = useMemo<V3Activity[]>(
    () =>
      data.activity.map((a) => ({
        id: a.id,
        type: TYPE_TO_FEED[a.type] ?? "vote",
        actor: {
          name: a.actorName,
          handle: a.actorHandle ?? "",
          avatar: a.actorAvatar ?? "",
        },
        target: a.target,
        detail: a.detail,
        createdAt: a.whenLabel,
      })),
    [data.activity]
  );

  return (
    <section className="border-b border-neutral-200 px-6 py-5 dark:border-neutral-900">
      <div className="mb-2 text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        Live activity
      </div>
      <V3ActivityFeed activities={activities} speed={28} verbOverrides={VERB_OVERRIDES} />
    </section>
  );
}
