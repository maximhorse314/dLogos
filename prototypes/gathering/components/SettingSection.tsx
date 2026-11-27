"use client";

import React from "react";
import type { GatheringData } from "./types";
import { SectionShell } from "./SectionShell";

interface SettingSectionProps {
  data: GatheringData;
}

/**
 * The set and setting: the bamboo path and the villa pavilion, with the
 * morning described alongside and the practical details underneath.
 */
export function SettingSection({ data }: SettingSectionProps) {
  return (
    <SectionShell
      id="setting"
      kicker="Set & setting"
      title="The Setting"
      subtitle={`${data.venue.name} · ${data.venue.area}, ${data.venue.city}`}
    >
      <div className="grid gap-4 sm:grid-cols-5">
        {/* The walk */}
        <figure className="sm:col-span-2">
          <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-dld-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={data.settingImages.grove}
              alt="The Sagano bamboo grove path, Arashiyama"
              className="aspect-[3/4] w-full object-cover"
            />
          </div>
          <figcaption className="font-dm-sans mt-2 text-xs text-gray-500">
            The bamboo path, walked in the private hour before the town wakes.
          </figcaption>
        </figure>

        {/* The pavilion + the prose */}
        <div className="flex flex-col gap-4 sm:col-span-3">
          <figure>
            <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-dld-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.settingImages.pavilion}
                alt="The garden pavilion at Okochi Sanso Villa"
                className="aspect-[16/9] w-full object-cover"
              />
            </div>
            <figcaption className="font-dm-sans mt-2 text-xs text-gray-500">
              Ōkōchi Sansō, where the path ends and the chairs wait.
            </figcaption>
          </figure>
          <div className="font-dm-sans space-y-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
            {data.settingParagraphs.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
        </div>
      </div>

      {/* Practical details */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.details.map((d) => (
          <div
            key={d.label}
            className="rounded-xl border border-gray-200 bg-white p-4 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm"
          >
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
              {d.label}
            </div>
            <p className="font-dm-sans mt-1 text-sm leading-snug text-gray-800 dark:text-gray-200">
              {d.value}
            </p>
          </div>
        ))}
      </div>
    </SectionShell>
  );
}
