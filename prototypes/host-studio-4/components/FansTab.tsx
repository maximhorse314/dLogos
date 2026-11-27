"use client";

import React, { useState } from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { AiSearch } from "./AiSearch";
import { FanDrawer } from "./FanDrawer";
import { SuggestedMessagesDeck } from "./SuggestedMessagesDeck";
import { TabHeader } from "./TabHeader";
import { TabStats } from "./TabStats";
import { WallOfLove } from "./WallOfLove";
import { initialsOf } from "./initials";
import {
  FAN_EXAMPLE_QUERIES, FAN_FILTERS, FAN_TABLE_PAGE, fanScore, formatCount, formatUsd,
  matchesFan, searchFans, visibleFanRows,
} from "./studioLogic";
import type { FanFilter } from "./studioLogic";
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
  const [pill, setPill] = useState<FanFilter>("all");

  // A typed query outranks the pill, and the pill row shows the result — the
  // same rule the guest board follows, so the box behaves identically here.
  const filter: FanFilter = studio.fanQuery.filter ?? pill;

  // studio.fans is already fanScore-ranked. Aggregate rows are pulled to the
  // end regardless of score: "Anonymous supporters" is a bucket, not a person,
  // so ranking it against named fans would read as a leaderboard position.
  const matched = searchFans(studio.fans, studio.fanQuery).filter((f) => matchesFan(f, filter));
  const named = matched.filter((f) => !f.isAnonymous);
  const anonymous = matched.filter((f) => f.isAnonymous);
  const ordered = [...named, ...anonymous];

  // One visible set feeding BOTH the table and the mobile cards, so the two
  // layouts can never disagree about how many rows are showing.
  const rows = visibleFanRows(ordered, expanded);
  const hidden = ordered.length - rows.length;

  /**
   * The rail counts the WHOLE fan base, never the filtered view: it is the
   * caption on the tab, not on the query. Votes are summed across every row
   * including the anonymous bucket, which is why this figure equals the guest
   * board's vote total exactly (pinned in dataArithmetic.test.ts) — the same
   * votes, counted once by who cast them and once by who they were for.
   */
  const votesCast = studio.fans.reduce((n, f) => n + f.votes, 0);
  const onBoard = studio.fans.filter((f) => !f.isAnonymous).length;

  // Everyone who isn't on the leaderboard. Derived, so the fan base is stated
  // in exactly one place (data.totalFans) and can't drift from the header.
  // Counted off the FULL roster, not the filtered one: narrowing to "pledged"
  // must not change how many other fans the show has.
  const moreFans = Math.max(0, studio.data.totalFans - onBoard);

  const cell = "px-3 py-3 text-sm tabular-nums text-gray-600 dark:text-gray-300";
  const head = "px-3 py-2 text-[11px] uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400 font-medium";

  const openIfNamed = (f: FanRow) => {
    if (!f.isAnonymous) studio.openFan(f.id);
  };

  return (
    <div className="space-y-8">
      {/* The leaderboard's own header IS the tab header, stats on its right —
          the same opening as Guests and Topics. The rail counts the WHOLE fan
          base, never a filtered view; CSV export lives in Settings. */}
      <TabHeader
        eyebrow="Leaderboard"
        title="Your top fans"
        sub="The people doing the most to get guests on your show."
        right={
          <TabStats
            stats={[
              { key: "fans", label: "Fans", value: formatCount(studio.data.totalFans) },
              { key: "board", label: "On the leaderboard", value: formatCount(onBoard) },
              { key: "votes", label: "Votes cast", value: formatCount(votesCast) },
            ]}
          />
        }
      />

      {/* What fans said in public, with the drafts to answer them on a rail
          beside it: read the room on the left, act on it on the right, without
          the two living on opposite ends of the tab. */}
      <div data-fans-top className="grid gap-8 lg:grid-cols-3 lg:items-start lg:gap-10">
        <div className="lg:col-span-2">
          <WallOfLove studio={studio} />
        </div>
        {/* A rule, not just a gap: two headed sections sharing a row read as
            one long section unless something says where one ends. */}
        <div className="border-t border-gray-200 pt-8 dark:border-white/10 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
          <SuggestedMessagesDeck studio={studio} />
        </div>
      </div>

      {/* The table arrives with no heading of its own: its header opened the
          tab. Search and pills stay glued to what they filter. */}
      <AiSearch
        id="fan-search"
        label="Search fans"
        placeholder="Search by name, or ask in plain words"
        value={studio.fanSearch}
        onChange={studio.setFanSearch}
        examples={FAN_EXAMPLE_QUERIES}
        interpreted={studio.fanQuery.interpreted}
      />

      {/* What a fan DID, which is the only thing this table ranks on. Counts
          come off the searched set, so a pill never promises rows a query has
          already excluded. */}
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter fans">
        {FAN_FILTERS.map((f) => {
          const count = searchFans(studio.fans, studio.fanQuery).filter(
            (row) => matchesFan(row, f.id) && !row.isAnonymous
          ).length;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === filter}
              data-fan-filter={f.id}
              onClick={() => {
                if (studio.fanQuery.filter) studio.setFanSearch("");
                setPill(f.id);
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                f.id === filter
                  ? "bg-dld-violet text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              {f.label}
              <span className="ml-1.5 tabular-nums opacity-60">{count}</span>
            </button>
          );
        })}
      </div>

      {ordered.length === 0 && (
        <p
          data-fans-empty
          className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15"
        >
          Nobody matches that.
        </p>
      )}

      {/* Table from sm up; stacked cards below, where 11 columns cannot fit.
          A header row over nothing reads as a broken table, so an empty result
          hides both layouts and leaves the message above to explain itself. */}
      <div
        className={`overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900 ${
          ordered.length === 0 ? "hidden" : "hidden sm:block"
        }`}
      >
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

      <ul className={`space-y-3 ${ordered.length === 0 ? "hidden" : "sm:hidden"}`}>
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

      <FanDrawer studio={studio} />
    </div>
  );
}
