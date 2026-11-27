"use client";

import React, { useMemo } from "react";
import { V3ActivityFeed } from "@/components/podcast/v3/V3ActivityFeed";
import type { V3Activity } from "@/components/podcast/v3/types";
import type { DebateData } from "./types";

interface LiveActivityStripProps {
  data: DebateData;
}

// Minutes back from "now" → ISO string. Lets the carousel show real
// "Xm ago" / "just now" labels via the feed's TimeAgoDisplay.
function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60 * 1000).toISOString();
}

function buildActivities(data: DebateData): V3Activity[] {
  const items: V3Activity[] = [];
  const minutesByLabel: Record<string, number> = {
    "just now": 0,
    "1m ago": 1,
    "4m ago": 4,
    "6m ago": 6,
    "8m ago": 8,
    "12m ago": 12,
    "14m ago": 14,
    "21m ago": 21,
  };

  for (const b of data.recentBackers) {
    const speaker = (b.side === "A" ? data.speakerA : data.speakerB).name.split(" ")[0];
    const dollars = Math.round(b.amountCents / 100);
    items.push({
      id: `backer-${b.id}`,
      type: "pledge",
      actor: { name: b.name, handle: b.handle, avatar: "" },
      target: speaker,
      detail: `$${dollars} stake on ${speaker}'s side`,
      createdAt: minutesAgo(minutesByLabel[b.whenLabel] ?? 5),
    });
  }

  const callers: Array<{ name: string; handle: string; minutesAgo: number; host: string }> = [
    { name: "Alex Chen", handle: "@alexc", minutesAgo: 3, host: data.podcastsInConsideration[0]?.host || "Lex" },
    { name: "Priya Rao", handle: "@priyar", minutesAgo: 6, host: data.podcastsInConsideration[1]?.host || "Andrew" },
    { name: "Marcus Vega", handle: "@marcusv", minutesAgo: 9, host: data.podcastsInConsideration[2]?.host || "Joe" },
  ];
  for (const c of callers) {
    items.push({
      id: `call-${c.name}`,
      type: "vote",
      actor: { name: c.name, handle: c.handle, avatar: "" },
      target: c.host,
      detail: `Called on ${c.host} to host this debate`,
      createdAt: minutesAgo(c.minutesAgo),
    });
  }

  items.push({
    id: "share-1",
    type: "share",
    actor: { name: "Olivia Reyes", handle: "@oreyes", avatar: "" },
    target: "the debate",
    detail: "Shared the debate with their followers",
    createdAt: minutesAgo(7),
  });
  items.push({
    id: "comment-1",
    type: "comment",
    actor: { name: "Dev Park", handle: "@devpark", avatar: "" },
    target: `${data.speakerA.name}'s opening`,
    detail: "Strongest case I've heard yet for openness.",
    createdAt: minutesAgo(9),
  });

  return items;
}

export function LiveActivityStrip({ data }: LiveActivityStripProps) {
  const activities = useMemo(() => buildActivities(data), [data]);
  return (
    <section className="border-t border-neutral-200 px-6 pt-6 pb-3 dark:border-neutral-900">
      <div className="mb-2 text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">Live activity</div>
      <V3ActivityFeed activities={activities} speed={26} verbOverrides={{ pledge: "backed", vote: "called on", share: "shared", comment: "commented on" }} />
    </section>
  );
}
