"use client";

import React, { useState } from "react";
import { LayoutGrid, Search, Send, Table2 } from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { Sparkline } from "./Sparkline";
import { GuestDrawer } from "./GuestDrawer";
import { SuggestedGuestsBand } from "./SuggestedGuestsBand";
import { filterGuestRows, formatCount } from "./studioLogic";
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

/** Canned phrasings, offered so the search box teaches its own vocabulary. */
const EXAMPLE_QUERIES = ["show me everyone contacted", "who has not been contacted", "who is scheduled"];

export function GuestsTab({ studio }: GuestsTabProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");

  const searched = filterGuestRows(studio.guests, studio.guestQuery);
  const rows = filter === "all" ? searched : searched.filter((g) => g.status === filter);

  const handleStatus = (id: string, name: string, next: GuestStatus) => {
    studio.setGuestStatus(id, next);
    toast.success(`Moved ${name} to ${STATUS_LABEL[next]}`);
  };

  /**
   * Outreach is the point of this board, and in v1 it was two clicks deep with
   * nothing on the card to say so. This opens the drawer already scrolled to
   * the composer; stopPropagation keeps the row's own open-at-the-top click
   * from firing as well.
   */
  const reachOutButton = (id: string, name: string) => (
    <Button
      variant="secondary"
      size="sm"
      data-guest-reach-out={id}
      aria-label={`Reach out to ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        studio.openGuestOutreach(id);
      }}
    >
      <Send className="mr-1.5 h-3.5 w-3.5" /> Reach out
    </Button>
  );

  const statusSelect = (g: { id: string; name: string; status: GuestStatus }) => (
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
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Guest requests</span>
          <h2 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Ranked by fans, not by who emailed you
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Ranked by fan demand. This is your booking pipeline.
          </p>
        </div>

        {/* Card list or database table. Same rows, same actions. */}
        <div className="flex gap-1 rounded-lg border border-gray-200 p-1 dark:border-white/10">
          {([
            { id: "cards", label: "Cards", Icon: LayoutGrid },
            { id: "table", label: "Table", Icon: Table2 },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={studio.guestView === id}
              data-guest-view={id}
              onClick={() => studio.setGuestView(id)}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-sm font-medium transition-colors ${
                studio.guestView === id
                  ? "bg-dld-violet text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Search */}
      <div>
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          />
          <label className="sr-only" htmlFor="guest-search">
            Search guests
          </label>
          <input
            id="guest-search"
            data-guest-search
            type="search"
            value={studio.guestSearch}
            onChange={(e) => studio.setGuestSearch(e.target.value)}
            placeholder="Search by name, or ask in plain words"
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {studio.guestQuery.interpreted ? (
            <span
              data-search-interpreted
              className="rounded-full bg-dld-violet/10 px-2.5 py-1 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300"
            >
              Read as: {studio.guestQuery.interpreted}
            </span>
          ) : (
            <>
              <span className="text-[11px] text-gray-400 dark:text-gray-500">Try:</span>
              {EXAMPLE_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  data-example-query={q}
                  onClick={() => studio.setGuestSearch(q)}
                  className="rounded-full border border-gray-200 px-2.5 py-1 text-[11px] text-gray-500 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/10 dark:hover:text-white"
                >
                  {q}
                </button>
              ))}
            </>
          )}
          <span className="ml-auto text-[11px] text-gray-400 dark:text-gray-500">
            Plain-word search is illustrative: a short list of phrasings, not a model.
          </span>
        </div>
      </div>

      {/* Status pills */}
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const count = f.id === "all" ? searched.length : searched.filter((g) => g.status === f.id).length;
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
        <p
          data-guest-empty
          className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15"
        >
          Nothing matches that.
        </p>
      ) : studio.guestView === "table" ? (
        <div
          data-guest-table
          className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
        >
          <table className="w-full min-w-[860px] border-collapse">
            <thead className="border-b border-gray-100 dark:border-white/5">
              <tr>
                {["Guest", "Handle", "Votes", "This week", "Stage & outreach"].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`px-3 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400 ${
                      i >= 2 ? "text-right" : "text-left"
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5">
              {rows.map((g) => (
                <tr
                  key={g.id}
                  data-guest-row={g.id}
                  onClick={() => studio.openGuest(g.id)}
                  className="cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                >
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <GoldRingAvatar
                        name={g.name}
                        imageUrl={g.imageUrl ? imageUrlOr(g.imageUrl, "") : null}
                        size="sm"
                      />
                      <span className="text-sm font-medium text-gray-900 dark:text-white">{g.name}</span>
                      {!g.isReal && (
                        <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                      )}
                    </div>
                  </td>
                  <td className="font-mono px-3 py-3 text-xs text-gray-400 dark:text-gray-500">
                    {g.handle ?? "no handle"}
                  </td>
                  <td className="px-3 py-3 text-right text-sm tabular-nums text-gray-900 dark:text-white">
                    {formatCount(g.votes)}
                  </td>
                  <td className="px-3 py-3 text-right text-sm tabular-nums text-gray-600 dark:text-gray-300">
                    {g.votesThisWeek > 0 ? `+${g.votesThisWeek}` : "0"}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-2">
                      {reachOutButton(g.id, g.name)}
                      {statusSelect(g)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="hs3-panel px-5">
          {rows.map((g) => (
            <li key={g.id}>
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
                /* v3: a hairline row with a violet edge that grows on hover,
                   not a boxed card. Ten stacked boxes read as ten things; ten
                   rules read as one ranked list, which is what a pipeline is. */
                className="hs3-lrow flex w-full cursor-pointer flex-wrap items-center gap-4 py-4 pr-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40"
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
                  {reachOutButton(g.id, g.name)}
                  {statusSelect(g)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <SuggestedGuestsBand studio={studio} />

      <GuestDrawer studio={studio} />
    </div>
  );
}
