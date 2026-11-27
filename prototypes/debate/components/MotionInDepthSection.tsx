"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Tweet } from "react-tweet";
import type { DebateData, Side } from "./types";
import { SideRingAvatar } from "./SideRingAvatar";

interface MotionInDepthSectionProps {
  data: DebateData;
}

function StatementCard({
  data,
  side,
}: {
  data: DebateData;
  side: Side;
}) {
  const [open, setOpen] = useState(false);
  const speaker = side === "A" ? data.speakerA : data.speakerB;

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-neutral-100 dark:hover:bg-neutral-900"
      >
        <div className="flex items-center gap-3">
          <SideRingAvatar side={side} src={speaker.image} alt={speaker.name} size={44} glow={false} />
          <div>
            <div className="text-xs uppercase tracking-[0.12em] text-neutral-500">Opening statement</div>
            <div className="text-sm font-semibold text-neutral-900 dark:text-white">{speaker.name}</div>
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-neutral-500 transition-transform dark:text-neutral-400 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="border-t border-neutral-200 px-5 py-4 text-sm leading-relaxed text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
          <p>{speaker.openingStatement}</p>
          {speaker.openingTweetId && (
            <div className="mt-4 flex justify-center">
              <Tweet id={speaker.openingTweetId} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MotionInDepthSection({ data }: MotionInDepthSectionProps) {
  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">The motion in depth</div>
      <h2 className="mt-2 font-author text-2xl font-bold text-neutral-900 dark:text-white sm:text-3xl">
        {data.motion}
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-700 dark:text-neutral-400">
        {data.motionContext}
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <StatementCard data={data} side="A" />
        <StatementCard data={data} side="B" />
      </div>
    </section>
  );
}
