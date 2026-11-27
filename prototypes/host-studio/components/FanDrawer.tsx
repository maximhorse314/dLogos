"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { V3ResponsiveModal } from "@/components/v3";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { fanScore, formatCount, formatUsd } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface FanDrawerProps {
  studio: StudioState;
}

export function FanDrawer({ studio }: FanDrawerProps) {
  const fan = studio.fans.find((f) => f.id === studio.openFanId) ?? null;

  return (
    <V3ResponsiveModal
      isOpen={!!fan}
      onClose={() => studio.openFan(null)}
      title={fan?.name ?? ""}
      maxWidth="max-w-xl"
    >
      {fan && (
        <div className="space-y-7 px-6 pb-8">
          <div className="flex items-center gap-4">
            {/* RAW src — the hexagon resolves and proxies internally (g66). */}
            <HexagonVoterAvatar src={fan.imageUrl} alt={fan.name} initials={initialsOf(fan.name)} size="lg" />
            <div className="min-w-0">
              <div className="font-author text-lg font-semibold text-gray-900 dark:text-white">{fan.name}</div>
              <div className="text-sm text-gray-500 dark:text-gray-400">
                {fan.handle && <span className="font-mono">{fan.handle} · </span>}
                Fan since {fan.firstSeen}
              </div>
              <div className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                Contribution score{" "}
                <span className="font-semibold tabular-nums text-gray-600 dark:text-gray-300">
                  {formatCount(Math.round(fanScore(fan)))}
                </span>
              </div>
            </div>
          </div>

          {/* Email */}
          <section>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <span className="font-mono min-w-0 flex-1 truncate text-sm text-gray-800 dark:text-gray-100">
                {fan.email}
              </span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                shared with consent
              </span>
              <Button
                variant="secondary"
                size="sm"
                data-copy-email
                onClick={() => void copyText(fan.email, "Email copied")}
              >
                Copy
              </Button>
            </div>
          </section>

          {/* Lifetime support — the vocabulary rules matter most here. */}
          <section className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900">
              <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                Boosted (charged)
              </div>
              <div className="font-author mt-1.5 text-[24px] font-semibold tabular-nums text-gray-900 dark:text-white">
                {formatUsd(fan.boostsCents)}
              </div>
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Already charged to help the campaign reach more people.</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900">
              <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                Pledged (if it happens)
              </div>
              <div className="font-author mt-1.5 text-[24px] font-semibold tabular-nums text-gray-900 dark:text-white">
                {formatUsd(fan.pledgesCents)}
              </div>
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Pledged. Charged only if the episode happens.</p>
            </div>
          </section>

          {/* Timeline */}
          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Activity</h4>
            {fan.timeline.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">No individual activity on this row.</p>
            ) : (
              <ol className="mt-3">
                {fan.timeline.map((e, i) => (
                  <li key={`${e.dateLabel}-${e.text}`} className="relative flex gap-4 pb-5 last:pb-0">
                    {i < fan.timeline.length - 1 && (
                      <span
                        aria-hidden
                        className="absolute left-[5px] top-3 h-full w-px bg-gray-200 dark:bg-white/10"
                      />
                    )}
                    <span className="relative z-10 mt-1.5 block h-[11px] w-[11px] flex-shrink-0 rounded-full bg-gradient-to-br from-[#FFCC5F] to-[#947845]" />
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
                        {e.dateLabel}
                      </div>
                      <div className="mt-0.5 text-sm leading-relaxed text-gray-700 dark:text-gray-200">{e.text}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </V3ResponsiveModal>
  );
}
