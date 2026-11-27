"use client";

import React from "react";
import NextLink from "next/link";
import { ArrowRight, TrendingUp } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import type { Campaign, UpdateRow } from "./types";

/**
 * Activity arriving on the fan's own campaigns — other people moving the
 * things you back. Fan actors wear the teal hex (the app's mark for voters);
 * milestone rows wear a gold trend mark instead of inventing a face.
 *
 * Live rows are the public global feed matched to the fan's campaigns, so an
 * account whose campaigns are quiet legitimately produces none. The whole
 * panel then renders nothing rather than an empty box implying it is broken.
 */
export function UpdatesPanel({
  updates,
  campaigns,
}: {
  updates: UpdateRow[];
  campaigns: Campaign[];
}) {
  if (updates.length === 0) return null;

  const hrefFor = (campaignId: string): string =>
    campaigns.find((c) => c.id === campaignId)?.href ?? "/explore";

  return (
    <section aria-labelledby="updates-h" className={x.panel}>
      <div className={x.panelHead}>
        <h2 id="updates-h" className={x.panelTitle}>
          Updates on your campaigns
        </h2>
      </div>
      <ul className={x.rowList}>
        {updates.map((u) => (
          <li key={u.id} className={x.row}>
            <NextLink href={hrefFor(u.campaignId)} className={x.rowLink}>
              {u.actorName ? (
                <HexagonVoterAvatar
                  alt={u.actorName}
                  initials={u.actorName
                    .split(" ")
                    .map((w) => w[0])
                    .join("")}
                  size="sm"
                />
              ) : (
                <span className={x.trendMark}>
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
              <span className={x.rowBody}>
                <span className={x.rowLabel}>
                  {u.actorName ? `${u.actorName} ${u.text}` : u.text}
                </span>
                <span className={x.rowDetail}>{u.timeAgo} ago</span>
              </span>
              <ArrowRight className={x.rowArrow} aria-hidden="true" />
            </NextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
