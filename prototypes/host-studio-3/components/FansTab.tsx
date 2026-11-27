"use client";

import React, { useState } from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { FanDrawer } from "./FanDrawer";
import { SuggestedMessagesDeck } from "./SuggestedMessagesDeck";
import { WallOfLove } from "./WallOfLove";
import { initialsOf } from "./initials";
import { fanScore, FAN_TABLE_PAGE, formatCount, formatUsd, visibleFanRows } from "./studioLogic";
import type { FanRow } from "./types";
import type { StudioState } from "./useStudio";

interface FansTabProps {
  studio: StudioState;
}

/** Top three get gold numerals — the same "people are gold" rule as the rings. */
const rankClass = (rank: number) =>
  rank <= 3
    ? "text-[#947845] dark:text-[#FFCC5F] font-semibold"
    : "text-gray-400 dark:text-gray-500";

export function FansTab({ studio }: FansTabProps) {
  const [expanded, setExpanded] = useState(false);

  // studio.fans is already fanScore-ranked. Aggregate rows are pulled to the
  // end regardless of score: "Anonymous supporters" is a bucket, not a person,
  // so ranking it against named fans would read as a leaderboard position.
  const named = studio.fans.filter((f) => !f.isAnonymous);
  const anonymous = studio.fans.filter((f) => f.isAnonymous);
  const ordered = [...named, ...anonymous];

  // One visible set feeding BOTH the table and the mobile cards, so the two
  // layouts can never disagree about how many rows are showing.
  const rows = visibleFanRows(ordered, expanded);
  const hidden = ordered.length - rows.length;

  // Everyone who isn't on the leaderboard. Derived, so the fan base is stated
  // in exactly one place (data.totalFans) and can't drift from the header.
  const moreFans = Math.max(0, studio.data.totalFans - named.length);

  const cell = "px-3 py-3 text-sm tabular-nums text-gray-600 dark:text-gray-300";
  const head = "px-3 py-2 text-[11px] uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400 font-medium";

  const openIfNamed = (f: FanRow) => {
    if (!f.isAnonymous) studio.openFan(f.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Leaderboard</span>
          <h2 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Ranked by everything they did
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            The people doing the most to get guests on your show.
          </p>
          <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
            Fans consented to share their email with you when they signed. Handle it like the gift it is.
          </p>
        </div>
        <Button variant="secondary" size="sm" data-export-csv onClick={() => studio.exportFansCsv()}>
          Export CSV
        </Button>
      </div>

      <SuggestedMessagesDeck studio={studio} />

      {/* Table from sm up; stacked cards below, where 11 columns cannot fit. */}
      <div className="hidden overflow-x-auto rounded-xl border border-gray-200 bg-white sm:block dark:border-white/10 dark:bg-gray-900">
        <table className="w-full min-w-[820px] border-collapse">
          <thead className="border-b border-gray-100 dark:border-white/5">
            <tr>
              <th scope="col" className={`${head} w-10 text-center`}>
                #
              </th>
              <th scope="col" className={`${head} text-left`}>
                Fan
              </th>
              <th scope="col" className={`${head} text-right`}>Votes</th>
              <th scope="col" className={`${head} text-right`}>Topics</th>
              <th scope="col" className={`${head} text-right`}>Comments</th>
              <th scope="col" className={`${head} text-right`}>Shares</th>
              <th scope="col" className={`${head} text-right`}>Referrals</th>
              <th scope="col" className={`${head} text-right`}>Boosted</th>
              <th scope="col" className={`${head} text-right`}>Pledged</th>
              <th scope="col" className={`${head} text-right`}>Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-white/5">
            {rows.map((f, i) => (
              <tr
                key={f.id}
                data-fan-row={f.id}
                data-fan-score={Math.round(fanScore(f))}
                onClick={() => openIfNamed(f)}
                className={
                  f.isAnonymous
                    ? "bg-gray-50/60 dark:bg-white/[0.02]"
                    : "cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                }
              >
                <td className={`${cell} text-center ${rankClass(i + 1)}`}>{f.isAnonymous ? "—" : i + 1}</td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    {/* RAW src — the hexagon owns its own resolve/proxy chain (g66). */}
                    <HexagonVoterAvatar
                      src={f.imageUrl}
                      alt={f.name}
                      initials={f.isAnonymous ? "?" : initialsOf(f.name)}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-gray-900 dark:text-white">{f.name}</div>
                      {f.isAnonymous ? (
                        <div className="truncate text-[11px] text-gray-500 dark:text-gray-400">
                          + {formatCount(moreFans)} more fans
                        </div>
                      ) : (
                        f.handle && (
                          <div className="font-mono truncate text-[11px] text-gray-400 dark:text-gray-500">
                            {f.handle}
                          </div>
                        )
                      )}
                    </div>
                  </div>
                </td>
                <td className={`${cell} text-right`}>{formatCount(f.votes)}</td>
                <td className={`${cell} text-right`}>{f.topics}</td>
                <td className={`${cell} text-right`}>{f.comments}</td>
                <td className={`${cell} text-right`}>{f.shares}</td>
                <td className={`${cell} text-right`}>{f.referrals}</td>
                <td className={`${cell} text-right`}>{formatUsd(f.boostsCents)}</td>
                <td className={`${cell} text-right`}>{formatUsd(f.pledgesCents)}</td>
                <td className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                  {f.isAnonymous ? (
                    <span className="text-gray-400 dark:text-gray-500">&mdash;</span>
                  ) : (
                    formatCount(Math.round(fanScore(f)))
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 sm:hidden">
        {rows.map((f, i) => (
          <li key={f.id}>
            <div
              data-fan-card={f.id}
              onClick={() => openIfNamed(f)}
              className={`rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900 ${
                f.isAnonymous ? "" : "cursor-pointer"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={`text-sm tabular-nums ${rankClass(i + 1)}`}>{f.isAnonymous ? "—" : i + 1}</span>
                <HexagonVoterAvatar
                  src={f.imageUrl}
                  alt={f.name}
                  initials={f.isAnonymous ? "?" : initialsOf(f.name)}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-gray-900 dark:text-white">{f.name}</div>
                  {f.isAnonymous ? (
                    <div className="truncate text-[11px] text-gray-500 dark:text-gray-400">
                      + {formatCount(moreFans)} more fans
                    </div>
                  ) : (
                    f.handle && (
                      <div className="font-mono truncate text-[11px] text-gray-400 dark:text-gray-500">{f.handle}</div>
                    )
                  )}
                </div>
                <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                  {f.isAnonymous ? (
                    <span className="text-gray-400 dark:text-gray-500">&mdash;</span>
                  ) : (
                    formatCount(Math.round(fanScore(f)))
                  )}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                <span>{f.votes} votes</span>
                <span>{f.shares} shares</span>
                <span>{f.referrals} referrals</span>
                <span>{formatUsd(f.boostsCents)} boosted</span>
                <span className="col-span-2">{formatUsd(f.pledgesCents)} pledged</span>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {/* Ten rows is a screen. The rest are one click away rather than a
          scroll that buries everything under this table. */}
      {ordered.length > FAN_TABLE_PAGE && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            data-fans-show-more
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? `Show top ${FAN_TABLE_PAGE}` : `Show more (${hidden})`}
          </Button>
        </div>
      )}

      <WallOfLove studio={studio} />

      <FanDrawer studio={studio} />
    </div>
  );
}
