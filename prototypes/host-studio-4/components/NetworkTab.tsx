"use client";

import React from "react";
import { Check, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import type { StudioState } from "./useStudio";

interface NetworkTabProps {
  studio: StudioState;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";

/**
 * Monogram tile. Same rule as the sponsor marks: we host no other show's
 * artwork, so a show is represented by its own initials rather than by a logo
 * we have no right to.
 */
function ShowMark({ name }: { name: string }) {
  return (
    <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
      <span className="font-author text-sm font-semibold text-gray-500 dark:text-gray-400">
        {initialsOf(name)}
      </span>
    </div>
  );
}

/**
 * Other hosts, and the one thing a host actually wants from them: a campaign
 * that runs on two boards at once.
 *
 * Connection state lives in useStudio rather than here, so a request survives
 * a tab switch. Every figure is illustrative and labeled, and no show's
 * artwork is used.
 */
export function NetworkTab({ studio }: NetworkTabProps) {
  const peers = studio.data.peerPodcasts;
  const connected = studio.connectedPeerIds.length;

  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Network
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Shows whose audience overlaps yours. A guest request that runs on two boards reaches twice the people
          for the same booking.
        </p>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Hosts worth knowing</span>
            <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
              {peers.length} shows that share your audience
            </h3>
          </div>
          <span className="font-mono rounded-full border border-gray-200 px-2.5 py-1 text-[11px] tabular-nums text-gray-500 dark:border-white/10 dark:text-gray-400">
            {connected} of {peers.length} contacted
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {peers.map((p) => {
            const on = studio.connectedPeerIds.includes(p.id);
            return (
              <div
                key={p.id}
                data-peer={p.id}
                data-peer-connected={on ? "true" : "false"}
                className={`${CARD} flex flex-col`}
              >
                <div className="flex items-start gap-3">
                  <ShowMark name={p.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-author truncate font-semibold text-gray-900 dark:text-white">
                        {p.name}
                      </span>
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                    </div>
                    <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                      {p.host} · {p.category}
                    </div>
                  </div>
                </div>

                <p className="mt-3 flex-1 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
                  {p.note}
                </p>

                <div className="mt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-gray-500 dark:text-gray-400">Audience overlap</span>
                    <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                      {p.overlapPct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-dld-violet/70 to-dld-violet"
                      style={{ width: `${p.overlapPct}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
                    {p.fansLabel} audience
                  </div>
                </div>

                <div className="mt-4">
                  {on ? (
                    <span
                      data-peer-state={p.id}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 px-3 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      <Check className="h-4 w-4" /> Request sent
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      data-peer-connect={p.id}
                      onClick={() => studio.connectPeer(p.id, p.name)}
                    >
                      Ask to collaborate
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Show and host names are real. Overlap figures and the notes are illustrative, and no relationship with
          any show is implied.
        </p>
      </section>

      <section data-network-group className={CARD}>
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20">
            <Users className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              Run a request as a group
            </h3>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              Three to five shows open the same guest request on the same day. Votes pool, the guest sees one
              number instead of five, and each show keeps its own episode. dLogos splits the pledges by the votes
              each board brought in.
            </p>
          </div>
          <Button
            size="sm"
            data-network-group-cta
            onClick={() =>
              toast.success("Group draft started", {
                description: "Prototype: the real studio invites the hosts you picked and opens one shared board.",
              })
            }
          >
            Start a group
          </Button>
        </div>
      </section>
    </div>
  );
}
