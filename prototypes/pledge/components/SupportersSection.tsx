"use client";

import React, { useMemo, useState } from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { formatUsd } from "./potLogic";
import { SectionShell } from "./SectionShell";
import type { Backer, PledgerRole, Supporter } from "./types";

interface SupportersSectionProps {
  backers: Backer[];
  supporters: Supporter[];
  onOpenPledge: () => void;
}

type TabId = "all" | "backers" | "boosters" | "supporters";

const COLLAPSED_COUNT = 8;

const ROLE_CHIP: Record<Exclude<PledgerRole, "fan">, { label: string; className: string }> = {
  host: { label: "Host", className: "bg-dld-violet/15 text-dld-violet dark:bg-dld-violet/25 dark:text-purple-200" },
  guest: { label: "Guest", className: "bg-amber-100 text-amber-700 dark:bg-dld-gold3/15 dark:text-dld-gold2" },
};

/** One normalized table row, whatever the source list. */
interface Row {
  id: string;
  name: string;
  handle?: string;
  initials: string;
  when: string;
  kind: "voted" | "pledged" | "boosted";
  amountCents?: number;
  comment?: string;
  role?: PledgerRole;
  isAnonymous?: boolean;
  isFounder?: boolean;
  isYou?: boolean;
  /** Backers keep their leaderboard rank for the Backers tab. */
  rank?: number;
}

function initialsFor(name: string, isAnonymous?: boolean): string {
  if (isAnonymous) return "?";
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase() || "?";
}

/** Coarse time-ago against the prototype's frozen "today" (2026-07-29). */
function timeAgo(pledgedAt: string): string {
  const days = Math.max(0, Math.round((Date.parse("2026-07-29") - Date.parse(pledgedAt)) / 86_400_000));
  if (days === 0) return "today";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.round(days / 7)}w ago`;
  return `${Math.round(days / 30)}mo ago`;
}

/**
 * The live page's Supporters section: one table, hairline-divided rows
 * (hex avatar, name, time, and the action line beneath — "Voted", a quoted
 * comment, or an amount), broken down by tab. Backers keeps the ranked
 * leaderboard semantics: rank numbers, amounts, founding badge, and the
 * HOST/GUEST principal chips — pledging is universal.
 */
export function SupportersSection({ backers, supporters, onOpenPledge }: SupportersSectionProps) {
  const [tab, setTab] = useState<TabId>("all");
  const [expanded, setExpanded] = useState(false);

  const backerRows = useMemo<Row[]>(
    () =>
      backers.map((backer, i) => ({
        id: `backer-${backer.id}`,
        name: backer.name,
        handle: backer.handle,
        initials: initialsFor(backer.name, backer.isAnonymous),
        when: backer.isYou ? "now" : timeAgo(backer.pledgedAt),
        kind: "pledged" as const,
        amountCents: backer.amountCents,
        role: backer.role,
        isAnonymous: backer.isAnonymous,
        isFounder: backer.isFounder,
        isYou: backer.isYou,
        rank: i + 1,
      })),
    [backers]
  );

  const communityRows = useMemo<Row[]>(
    () =>
      supporters
        .filter((s) => s.kind !== "pledged") // pledgers come from the live backer board
        .map((s) => ({ ...s, initials: s.initials })),
    [supporters]
  );

  const rows = useMemo<Row[]>(() => {
    if (tab === "backers") return backerRows;
    if (tab === "boosters") return communityRows.filter((r) => r.kind === "boosted");
    if (tab === "supporters") return communityRows.filter((r) => r.kind === "voted");
    // All: the backer board first (it carries the principal chips), then the crowd.
    return [...backerRows, ...communityRows];
  }, [tab, backerRows, communityRows]);

  const visible = expanded ? rows : rows.slice(0, COLLAPSED_COUNT);

  const TABS: { id: TabId; label: string; count: number }[] = [
    { id: "all", label: "All", count: backerRows.length + communityRows.length },
    { id: "backers", label: "Backers", count: backerRows.length },
    { id: "boosters", label: "Boosters", count: communityRows.filter((r) => r.kind === "boosted").length },
    { id: "supporters", label: "Supporters", count: communityRows.filter((r) => r.kind === "voted").length },
  ];

  return (
    <SectionShell
      id="supporters"
      title="Supporters"
      rightContent={
        <div className="flex gap-1" role="tablist" aria-label="Supporter type">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setExpanded(false);
              }}
              className={`font-dm-sans rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-white"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-dld-violet/10 dark:hover:text-gray-300"
              }`}
            >
              {t.label} <span className="tabular-nums opacity-60">{t.count}</span>
            </button>
          ))}
        </div>
      }
    >
      {rows.length === 0 ? (
        <div className="font-dm-sans rounded-2xl border border-dashed border-gray-300 p-5 text-sm text-gray-500 dark:border-white/15">
          {tab === "backers" || tab === "all" ? (
            <>
              Nobody on the board yet. The founding pledge takes rank #1.{" "}
              <button
                type="button"
                onClick={onOpenPledge}
                className="font-semibold text-dld-violet underline-offset-4 hover:underline"
              >
                Make it yours
              </button>
              .
            </>
          ) : (
            <>Nothing here yet.</>
          )}
        </div>
      ) : (
        <ul>
          {visible.map((row) => {
            const roleChip = row.role && row.role !== "fan" ? ROLE_CHIP[row.role] : null;
            return (
              <li
                key={row.id}
                className={`flex gap-4 border-b border-gray-100 py-4 last:border-b-0 dark:border-white/[0.06] ${
                  row.isYou ? "-mx-3 rounded-xl bg-dld-violet/5 px-3 dark:bg-dld-violet/10" : ""
                }`}
              >
                {tab === "backers" && (
                  <span
                    className={`w-6 flex-shrink-0 pt-2 text-right font-mono text-sm tabular-nums ${
                      (row.rank ?? 99) <= 3
                        ? "font-bold text-amber-600 dark:text-dld-gold2"
                        : "text-gray-400 dark:text-gray-600"
                    }`}
                  >
                    {row.rank}
                  </span>
                )}
                <HexagonVoterAvatar
                  alt={row.name}
                  initials={row.initials}
                  size="sm"
                  variant={row.kind === "pledged" ? "gold" : "teal"}
                />
                <div className="min-w-0 flex-1">
                  <div className="font-dm-sans flex flex-wrap items-baseline gap-x-2">
                    <span
                      className={`text-sm font-bold ${
                        row.isAnonymous ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-white"
                      }`}
                    >
                      {row.isYou ? "You" : row.name}
                    </span>
                    {row.handle && !row.isAnonymous && (
                      <span className="text-xs text-gray-400 dark:text-gray-500">{row.handle}</span>
                    )}
                    <span className="text-xs text-gray-400 dark:text-gray-500">{row.when}</span>
                    {roleChip && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${roleChip.className}`}
                      >
                        {roleChip.label}
                      </span>
                    )}
                    {row.isFounder && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:bg-dld-gold3/15 dark:text-dld-gold2">
                        Founding pledge
                      </span>
                    )}
                  </div>
                  <div className="font-dm-sans mt-1 text-sm text-gray-500 dark:text-gray-400">
                    {row.comment ? (
                      <span className="text-gray-700 dark:text-gray-300">&ldquo;{row.comment}&rdquo;</span>
                    ) : row.kind === "pledged" ? (
                      <span className="font-semibold text-amber-700 dark:text-dld-gold2">Pledged</span>
                    ) : row.kind === "boosted" ? (
                      <span className="font-semibold text-sky-600 dark:text-sky-300">
                        Boosted {row.amountCents ? formatUsd(row.amountCents) : ""}
                      </span>
                    ) : (
                      "Voted"
                    )}
                  </div>
                </div>
                {row.kind === "pledged" && row.amountCents !== undefined && (
                  <span className="font-dm-sans flex-shrink-0 pt-1 text-sm font-bold tabular-nums text-gray-900 dark:text-white">
                    {formatUsd(row.amountCents)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {rows.length > COLLAPSED_COUNT && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="font-dm-sans mt-3 text-sm text-gray-500 underline-offset-4 hover:text-gray-900 hover:underline dark:hover:text-white"
        >
          {expanded ? "Show fewer" : `See all ${rows.length}`}
        </button>
      )}
    </SectionShell>
  );
}
