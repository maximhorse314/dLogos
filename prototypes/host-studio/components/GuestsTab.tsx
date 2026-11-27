"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { GoldRingAvatar } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import { Sparkline } from "./Sparkline";
import { GuestDrawer } from "./GuestDrawer";
import { formatCount } from "./studioLogic";
import type { GuestStatus } from "./types";
import type { StudioState } from "./useStudio";

interface GuestsTabProps {
  studio: StudioState;
}

type StatusFilter = "all" | GuestStatus;

const STATUS_ORDER: GuestStatus[] = ["new", "contacted", "scheduled", "appeared"];

const STATUS_LABEL: Record<GuestStatus, string> = {
  new: "New",
  contacted: "Contacted",
  scheduled: "Scheduled",
  appeared: "Appeared",
};

const STATUS_CHIP: Record<GuestStatus, string> = {
  new: "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300",
  contacted: "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  scheduled: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  appeared: "bg-[#947845]/10 text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]",
};

const FILTERS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "All" },
  ...STATUS_ORDER.map((s) => ({ id: s as StatusFilter, label: STATUS_LABEL[s] })),
];

export function GuestsTab({ studio }: GuestsTabProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const rows = filter === "all" ? studio.guests : studio.guests.filter((g) => g.status === filter);

  const handleStatus = (id: string, name: string, next: GuestStatus) => {
    studio.setGuestStatus(id, next);
    toast.success(`Moved ${name} to ${STATUS_LABEL[next]}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Guest requests
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Ranked by fan demand. This is your booking pipeline.
        </p>
      </div>

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const count = f.id === "all" ? studio.guests.length : studio.guests.filter((g) => g.status === f.id).length;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === filter}
              data-guest-filter={f.id}
              onClick={() => setFilter(f.id)}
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

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15">
          Nothing in this stage yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((g) => (
            <li key={g.id}>
              {/* Whole row opens the drawer; the status select stops propagation
                  so changing stage doesn't also open the guest. */}
              <div
                role="button"
                tabIndex={0}
                data-guest-row={g.id}
                onClick={() => studio.openGuest(g.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    studio.openGuest(g.id);
                  }
                }}
                className="flex w-full cursor-pointer flex-wrap items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 text-left transition-colors hover:border-dld-violet/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-900"
              >
                <GoldRingAvatar
                  name={g.name}
                  imageUrl={g.imageUrl ? imageUrlOr(g.imageUrl, "") : null}
                  size="md"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{g.name}</span>
                    {g.handle && (
                      <span className="font-mono text-xs text-gray-400 dark:text-gray-500">{g.handle}</span>
                    )}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CHIP[g.status]}`}>
                      {STATUS_LABEL[g.status]}
                    </span>
                    {!g.isReal && (
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-sm text-gray-500 dark:text-gray-400">{g.bio}</p>
                </div>

                <div className="flex flex-shrink-0 items-center gap-4">
                  <div className="text-right">
                    <div className="text-[22px] font-semibold leading-none tabular-nums text-gray-900 dark:text-white">
                      {formatCount(g.votes)}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">votes</div>
                  </div>

                  <Sparkline points={g.votesTrend} className="hidden h-7 w-24 text-dld-violet sm:block" />

                  {g.votesThisWeek > 0 && (
                    <span className="whitespace-nowrap rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                      ▲ {g.votesThisWeek} this week
                    </span>
                  )}

                  <select
                    value={g.status}
                    data-guest-status={g.id}
                    aria-label={`Stage for ${g.name}`}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      e.stopPropagation();
                      handleStatus(g.id, g.name, e.target.value as GuestStatus);
                    }}
                    className="rounded-lg border border-gray-200 bg-transparent px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:text-gray-200"
                  >
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <GuestDrawer studio={studio} />
    </div>
  );
}
