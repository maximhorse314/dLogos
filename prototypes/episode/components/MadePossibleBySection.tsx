"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { EpisodeData } from "./types";

/** Headerless fan band — the teal-hex fans who shaped the episode by
 *  nominating the guest, voting up topics, and submitting questions.
 *  Sits at the very top of the content column. */
export function FanWallSection({ data }: { data: EpisodeData }) {
  return (
    <section className="scroll-mt-28 py-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {data.recentFans.map((f) => (
            <HexagonVoterAvatar key={f.id} src={f.anonymous ? null : f.avatar ?? null} alt={f.name} initials={f.initials} size="md" />
          ))}
          <div className="flex h-10 items-center rounded-full bg-gray-100 px-3 text-xs font-semibold text-gray-600 dark:bg-dld-white/[0.06] dark:text-gray-300">
            +{(data.shapedBy.fansCount - data.recentFans.length).toLocaleString()}
          </div>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          <span className="font-semibold text-gray-900 dark:text-white">Shaped by {data.shapedBy.fansCount.toLocaleString()} fans</span>{" "}
          who nominated {data.speakers[1]?.name.split(" ")[0]}, voted up the topics, and wrote the questions.
        </p>
      </div>
    </section>
  );
}
