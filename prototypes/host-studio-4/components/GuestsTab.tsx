"use client";

import React, { useState } from "react";
import { Archive, RotateCcw, Send, Star } from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { AiSearch } from "./AiSearch";
import { GuestDrawer } from "./GuestDrawer";
import { SuggestedGuestsBand } from "./SuggestedGuestsBand";
import { TabHeader } from "./TabHeader";
import { TabStats } from "./TabStats";
import { ViewToggle } from "./ViewToggle";
import { filterGuestRows, formatCount, GUEST_EXAMPLE_QUERIES } from "./studioLogic";
import type { GuestStatus } from "./types";
import type { StudioState } from "./useStudio";

interface GuestsTabProps {
  studio: StudioState;
}

type StatusFilter = "all" | GuestStatus;

/** The pipeline, in the order a request moves through it. Archived is not a
    stage, so it sits outside this order and gets its own filter at the end. */
const STATUS_ORDER: GuestStatus[] = ["new", "interested", "contacted", "scheduled", "appeared"];

const STATUS_LABEL: Record<GuestStatus, string> = {
  new: "New",
  interested: "Interested",
  contacted: "Contacted",
  scheduled: "Scheduled",
  appeared: "Appeared",
  archived: "Archived",
};

const STATUS_CHIP: Record<GuestStatus, string> = {
  new: "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300",
  interested: "bg-sky-500/10 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
  contacted: "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  scheduled: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  appeared: "bg-[#947845]/10 text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]",
  archived: "bg-gray-500/10 text-gray-500 dark:bg-white/10 dark:text-gray-400",
};

const FILTERS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "All" },
  ...STATUS_ORDER.map((s) => ({ id: s as StatusFilter, label: STATUS_LABEL[s] })),
  { id: "archived", label: "Archived" },
];

export function GuestsTab({ studio }: GuestsTabProps) {
  const [pill, setPill] = useState<StatusFilter>("all");

  /**
   * The typed query outranks the pill. Without this, "show me the archived
   * ones" resolved to `archived` while the pill still said All, and All
   * excludes archived: the host asked a question the studio understood and got
   * an empty board back. The pill row renders the EFFECTIVE filter, so the
   * answer is always visible as a selected pill.
   */
  const filter: StatusFilter = studio.guestQuery.status ?? pill;

  const searched = filterGuestRows(studio.guests, studio.guestQuery);
  // "All" means the working board: archived rows appear only under their own
  // filter, otherwise archiving something would not visibly do anything.
  const rows =
    filter === "all" ? searched.filter((g) => g.status !== "archived") : searched.filter((g) => g.status === filter);

  // Every request on the board, archived included: archiving takes a row off
  // the working list, it does not delete the votes behind it. Counting only
  // the visible ones would put a second, smaller "votes" figure on this tab
  // than the one the Fans tab shows for the same votes.
  const totalVotes = studio.guests.reduce((n, g) => n + g.votes, 0);
  const newThisWeek = studio.guests.reduce((n, g) => n + g.votesThisWeek, 0);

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

  /**
   * The row's own verdicts. Interested is a flag, not outreach; Archive takes
   * the request off the working board without deleting anything (the votes are
   * real); an archived row offers Restore instead. The stage select moved into
   * the side panel — three verbs beat a dropdown a host has to parse.
   */
  const rowActions = (g: { id: string; name: string; status: GuestStatus }) => (
    <div className="flex flex-shrink-0 items-center gap-1.5">
      {reachOutButton(g.id, g.name)}
      {g.status === "archived" ? (
        <button
          type="button"
          data-guest-restore={g.id}
          aria-label={`Restore ${g.name}`}
          onClick={(e) => {
            e.stopPropagation();
            handleStatus(g.id, g.name, "new");
          }}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Restore
        </button>
      ) : (
        <>
          {g.status !== "interested" && (
            <button
              type="button"
              data-guest-interested={g.id}
              aria-label={`Mark ${g.name} as interested`}
              onClick={(e) => {
                e.stopPropagation();
                handleStatus(g.id, g.name, "interested");
              }}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
            >
              <Star className="h-3.5 w-3.5" /> Interested
            </button>
          )}
          <button
            type="button"
            data-guest-archive={g.id}
            aria-label={`Archive ${g.name}`}
            title="Archive"
            onClick={(e) => {
              e.stopPropagation();
              handleStatus(g.id, g.name, "archived");
            }}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:text-gray-900 dark:hover:text-white"
          >
            <Archive className="h-4 w-4" />
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-8">
      <TabHeader
        eyebrow="Guest requests"
        title="Your most requested guests"
        sub="This is your booking pipeline, driven by your audience."
        right={
          <TabStats
            stats={[
              { key: "requests", label: "Requests", value: formatCount(studio.guests.length) },
              { key: "votes", label: "Votes", value: formatCount(totalVotes) },
              { key: "week", label: "New this week", value: `+${formatCount(newThisWeek)}` },
            ]}
          />
        }
      />

      <AiSearch
        id="guest-search"
        label="Search guests"
        placeholder="Search by name, or ask in plain words"
        value={studio.guestSearch}
        onChange={studio.setGuestSearch}
        examples={GUEST_EXAMPLE_QUERIES}
        interpreted={studio.guestQuery.interpreted}
      />

      {/* Status pills, with the view switch on the same line: the Cards/Table
          pair sits directly above the list it drives, on every list tab. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-1" role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const count = f.id === "all" ? searched.length : searched.filter((g) => g.status === f.id).length;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === filter}
              data-guest-filter={f.id}
              /* Picking a pill has to beat whatever the box interpreted, or a
                 stale query would silently override the click. */
              onClick={() => {
                if (studio.guestQuery.status) studio.setGuestSearch("");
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
        <ViewToggle name="guest" value={studio.guestView} onChange={studio.setGuestView} />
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
                {["Guest", "Handle", "Votes", "This week", "Actions"].map((h, i) => (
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
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CHIP[g.status]}`}>
                        {STATUS_LABEL[g.status]}
                      </span>
                      {!g.isReal && (
                        <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                      )}
                    </div>
                  </td>
                  <td className="font-mono px-3 py-3 text-xs text-gray-400 dark:text-gray-500">
                    {g.handle ?? "no handle"}
                  </td>
                  <td className="px-3 py-3 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {formatCount(g.votes)}
                  </td>
                  <td className="px-3 py-3 text-right text-xs tabular-nums text-gray-400 dark:text-gray-500">
                    {g.votesThisWeek > 0 ? `+${g.votesThisWeek}` : "0"}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end">{rowActions(g)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="hs4-panel divide-y divide-gray-100 px-5 dark:divide-white/5">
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
                /* The fans table's row grammar: hairline dividers on the
                   list, a quiet background change on hover. hs4-lrow's violet
                   edge bar + hover indent read as stray marks here (and moved
                   the row under the cursor). */
                className="flex w-full cursor-pointer flex-wrap items-center gap-4 py-4 pr-2 text-left transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:hover:bg-white/[0.03]"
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
                {/* The count is the row's headline again — the board ranks by
                    it, so it earns the display size. Vertically centred with
                    the row, actions beside it. */}
                <div className="flex flex-shrink-0 items-center gap-6">
                  <div className="text-right">
                    <div className="font-author hs4-big text-[26px] leading-none tabular-nums text-gray-900 dark:text-white">
                      {formatCount(g.votes)}
                    </div>
                    <div className="font-mono mt-1.5 flex items-center justify-end gap-1.5 text-[10px] uppercase tracking-[0.14em]">
                      <span className="text-gray-400 dark:text-gray-500">Votes</span>
                      {g.votesThisWeek > 0 && (
                        <span className="hs4-delta-up tabular-nums">↑ {g.votesThisWeek} wk</span>
                      )}
                    </div>
                  </div>
                  {rowActions(g)}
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
