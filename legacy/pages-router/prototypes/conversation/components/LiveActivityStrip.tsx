"use client";

import React, { useMemo } from "react";
import { V3ActivityFeed } from "@/components/podcast/v3/V3ActivityFeed";
import type { V3Activity } from "@/components/podcast/v3/types";
import { estimateBoostReach } from "@/lib/boost/constants";
import type { ConversationData } from "./types";

interface LiveActivityStripProps {
  data: ConversationData;
}

// Minutes back from "now" → ISO string, so the feed renders real "Xm ago" labels.
function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60 * 1000).toISOString();
}

const SUPPORTER_MINUTES: Record<string, number> = {
  "just now": 0,
  "2m ago": 2,
  "9m ago": 9,
  "14m ago": 14,
  "26m ago": 26,
  "38m ago": 38,
  "1h ago": 60,
  "2h ago": 120,
};

function buildActivities(data: ConversationData): V3Activity[] {
  const pairing = `${data.speakerA.shortName} × ${data.speakerB.shortName}`;
  const items: V3Activity[] = [];

  for (const s of data.supporters) {
    items.push({
      id: `vote-${s.id}`,
      type: "vote",
      actor: { name: s.name, handle: s.handle, avatar: s.avatar ?? "" },
      target: pairing,
      detail: s.comment ?? `Voted for ${pairing}`,
      createdAt: minutesAgo(SUPPORTER_MINUTES[s.whenLabel] ?? 30),
    });
  }

  const venueCallers: Array<{ name: string; handle: string; min: number; venueIdx: number }> = [
    { name: "Alex Chen", handle: "@alexc", min: 4, venueIdx: 0 },
    { name: "Priya Rao", handle: "@priyar", min: 11, venueIdx: 1 },
    { name: "Marcus Vega", handle: "@marcusv", min: 19, venueIdx: 2 },
  ];
  for (const c of venueCallers) {
    const venue = data.venues[c.venueIdx];
    if (!venue) continue;
    items.push({
      id: `venue-${c.handle}`,
      // "topic" (not "pledge") so the venue-call verb override can't collide
      // with boosted rows — verbOverrides key on type, and boosts are pledges.
      type: "topic",
      actor: { name: c.name, handle: c.handle, avatar: "" },
      target: venue.name,
      detail: `Wants this one on ${venue.name}`,
      createdAt: minutesAgo(c.min),
    });
  }

  // Boost activity — the `boosted` flag gives these rows the feed's gold ring
  // + "Boosted" pill treatment.
  const boosters: Array<{ name: string; handle: string; min: number; usd: number }> = [
    { name: "Quentin Nguyen", handle: "@qnguyen", min: 5, usd: 250 },
    { name: "Ravi Iyer", handle: "@raviiyer", min: 33, usd: 50 },
    { name: "Eva Volkov", handle: "@eva_v", min: 75, usd: 25 },
  ];
  for (const b of boosters) {
    items.push({
      id: `boost-${b.handle}`,
      type: "pledge",
      // The feed renders "actor verb target" inline (detail only shows in the
      // popover), so the dollar amount goes in target: "Quentin boosted $250".
      target: `$${b.usd.toLocaleString()}`,
      actor: { name: b.name, handle: b.handle, avatar: "" },
      detail: `$${b.usd} boost — reaching ~${estimateBoostReach(b.usd).toLocaleString()} more people`,
      createdAt: minutesAgo(b.min),
      boosted: true,
    });
  }

  const topTopic = data.topics[0];
  if (topTopic) {
    items.push({
      id: "topic-1",
      type: "comment",
      actor: { name: "Dev Park", handle: "@devpark", avatar: "" },
      target: "the discussion",
      detail: topTopic.text,
      createdAt: minutesAgo(7),
    });
  }
  items.push({
    id: "share-1",
    type: "share",
    actor: { name: "Olivia Reyes", handle: "@oreyes", avatar: "" },
    target: "the nomination",
    detail: "Shared the nomination with their followers",
    createdAt: minutesAgo(16),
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
        verbOverrides={{ vote: "voted for", topic: "called on", share: "shared", comment: "suggested for" }}
      />
    </section>
  );
}
