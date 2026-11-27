"use client";

import React, { useMemo } from "react";
import { V3ActivityFeed } from "@/components/podcast/v3/V3ActivityFeed";
import type { V3Activity } from "@/components/podcast/v3/types";
import type { GatheringData } from "./types";

interface LiveActivityStripProps {
  data: GatheringData;
}

function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60 * 1000).toISOString();
}

const WHEN_MINUTES: Record<string, number> = {
  "just now": 0,
  "3m ago": 3,
  "11m ago": 11,
  "26m ago": 26,
  "1h ago": 60,
  "2h ago": 120,
  "3h ago": 180,
  "5h ago": 300,
};

function buildActivities(data: GatheringData): V3Activity[] {
  const items: V3Activity[] = [];

  for (const a of data.attendees) {
    items.push({
      id: `rsvp-${a.id}`,
      // "vote" verb-overridden to the RSVP action; livestream joins read as
      // "topic" so the two verbs don't collide.
      type: a.seat ? "vote" : "topic",
      actor: { name: a.name, handle: a.handle, avatar: a.avatar ?? "" },
      target: a.seat ? `seat #${a.seat}` : "the livestream",
      detail: a.comment ?? (a.from ? `Traveling from ${a.from}` : undefined),
      createdAt: minutesAgo(WHEN_MINUTES[a.whenLabel] ?? 45),
    });
  }

  items.push({
    id: "sponsor-1",
    type: "pledge",
    actor: { name: "Quentin Nguyen", handle: "@qnguyen", avatar: "" },
    target: "3 student seats",
    detail: "$120 sponsorship, covering 3 of the 30 held student seats",
    createdAt: minutesAgo(38),
    boosted: true,
  });
  items.push({
    id: "share-1",
    type: "share",
    actor: { name: "Olivia Reyes", handle: "@oreyes", avatar: "" },
    target: "the gathering",
    detail: "Shared the gathering with their followers",
    createdAt: minutesAgo(52),
  });

  return items;
}

export function LiveActivityStrip({ data }: LiveActivityStripProps) {
  const activities = useMemo(() => buildActivities(data), [data]);
  return (
    <section className="border-t border-gray-200 pb-3 pt-6 dark:border-white/10">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500 dark:text-gray-500">
        Live activity
      </div>
      <V3ActivityFeed
        activities={activities}
        speed={26}
        verbOverrides={{ vote: "claimed", topic: "joined", share: "shared", comment: "asked" }}
      />
    </section>
  );
}
