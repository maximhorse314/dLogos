"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { TopicData, TopicFan } from "./types";

/**
 * Anonymous tile that exactly mirrors HexagonVoterAvatar's geometry — the
 * SVG hex mask, the teal-gradient stroke, the size="lg" 48x48 box — so the
 * outer hexagon visually matches its named neighbours pixel-for-pixel. We
 * use a large centered "?" instead of a Lucide User icon (which read too
 * small in earlier screenshots) so the tile carries the same visual weight.
 */
function AnonymousFanHex() {
  const hexMask = {
    WebkitMask: "url('/svgs/hexagon.svg') no-repeat center/contain",
    mask: "url('/svgs/hexagon.svg') no-repeat center/contain",
  };
  return (
    <div className="relative inline-block h-12 w-12 overflow-visible" aria-label="Anonymous supporter">
      <div className="absolute inset-0 flex items-center justify-center bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300" style={hexMask}>
        <span className="text-base font-bold leading-none">?</span>
      </div>
      <svg
        className="pointer-events-none absolute inset-0"
        width="100%"
        height="100%"
        style={{ overflow: "visible" }}
        viewBox="0 0 182 200"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id="anon-hex-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#5eead4" />
            <stop offset="50%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#0d9488" />
          </linearGradient>
        </defs>
        <path
          d="M98 4 L171 46 Q178 50 178 58 L178 142 Q178 150 171 154 L98 196 Q91 200 84 196 L11 154 Q4 150 4 142 L4 58 Q4 50 11 46 L84 4 Q91 0 98 4 Z"
          fill="none"
          stroke="url(#anon-hex-grad)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function FanTile({ fan }: { fan: TopicFan }) {
  if (fan.anonymous) {
    return (
      <div className="flex flex-col items-center gap-1.5">
        <AnonymousFanHex />
        <span className="text-[10px] italic text-neutral-500">anonymous</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1.5">
      <HexagonVoterAvatar
        src={fan.avatar ?? null}
        alt={fan.name}
        initials={fan.initials}
        size="lg"
      />
      <span className="text-[10px] text-neutral-500">{fan.name.split(" ")[0]}</span>
    </div>
  );
}

interface TopicFanWallSectionProps {
  data: TopicData;
}

export function TopicFanWallSection({ data }: TopicFanWallSectionProps) {
  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        Fans pushing this topic
      </div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        The signal is coming from these folks.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Recent fans who&apos;ve nominated, voted, or commented on this topic.
      </p>
      <div className="mt-5 flex flex-wrap gap-4">
        {data.recentFans.map((f) => (
          <FanTile key={f.id} fan={f} />
        ))}
      </div>
    </section>
  );
}
