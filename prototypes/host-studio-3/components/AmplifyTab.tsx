"use client";

import React, { useState } from "react";
import { Copy, Flame, Megaphone, Scissors } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { boostImpressions, formatCount, formatUsd } from "./studioLogic";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface AmplifyTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";

/**
 * Paid reach, a way to start a conversation yourself, and what comparable
 * shows are doing.
 *
 * The nomination-boost placement quotes reach through the SAME function the
 * Pledges tab uses, so the two tabs cannot disagree about what a dollar buys.
 * Everything else here is demo pricing and says so.
 */
export function AmplifyTab({ studio, onNavigate }: AmplifyTabProps) {
  const [name, setName] = useState("");
  const [whyNow, setWhyNow] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  const { placements, peerMoves, hotGuests, clipIdeas, episodes } = studio.data;
  const suggestions = studio.data.suggestedGuests;

  const inputClass =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white";

  const launch = () => {
    if (studio.startNomination(name, whyNow)) {
      setName("");
      setWhyNow("");
      setPicked(null);
    }
  };

  const episodeTitle = (id: string) => episodes.find((e) => e.id === id)?.title ?? "an episode";

  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Amplify
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Buy reach on dLogos, open a request yourself, and see what comparable shows are running.
        </p>
      </div>

      {/* 1 — Placements */}
      <section className="space-y-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Promote on dLogos</span>
          <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Put a request in front of people already voting
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Placements that put an open request in front of people who are already voting on something.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {placements.map((p) => (
            <div key={p.id} data-placement={p.id} className={`${CARD} flex flex-col`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-author font-semibold text-gray-900 dark:text-white">{p.name}</div>
                  <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{p.surface}</p>
                </div>
                <div className="flex-shrink-0 text-right">
                  <div className="font-author text-lg font-semibold tabular-nums text-gray-900 dark:text-white">
                    {formatUsd(p.priceCents)}
                  </div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">{p.unit}</div>
                </div>
              </div>

              <p className="font-mono mt-3 text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                {p.reach}
                {p.id === "pl-boost" && (
                  <>
                    {" "}
                    · {formatUsd(p.priceCents)} reaches about{" "}
                    <span data-placement-reach={p.id}>{formatCount(boostImpressions(p.priceCents))}</span>
                  </>
                )}
              </p>
              <p className="mt-1 flex-1 text-[11px] text-gray-400 dark:text-gray-500">{p.inventory}</p>

              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                data-placement-book={p.id}
                onClick={() =>
                  toast.success(`${p.name} held for you`, {
                    description: "Prototype: nothing is charged. The real studio takes payment at checkout.",
                  })
                }
              >
                Hold this slot
              </Button>
            </div>
          ))}
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Demo pricing and illustrative reach. Availability shown here is not live inventory.
        </p>
      </section>

      {/* 2 — Call for dialogue */}
      <section className="space-y-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Call for dialogue</span>
          <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Open a request yourself
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Open a request yourself. It joins your board at zero votes, the same as one your audience opened, so
            the number under it stays honest.
          </p>
        </div>

        <div data-call-composer className={CARD}>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={picked === s.id}
                data-call-pick={s.id}
                onClick={() => {
                  setPicked(s.id);
                  setName(s.name);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  picked === s.id
                    ? "bg-dld-violet text-white"
                    : "border border-gray-200 text-gray-600 hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-300"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div className="relative mt-4 space-y-3">
            <div>
              <label className="block text-xs text-gray-500 dark:text-gray-400" htmlFor="call-name">
                Who do you want on the show
              </label>
              <input
                id="call-name"
                data-call-name
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setPicked(null);
                }}
                placeholder="A name, or pick one above"
                className={`${inputClass} mt-1`}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 dark:text-gray-400" htmlFor="call-why">
                Why now
              </label>
              <input
                id="call-why"
                data-call-why
                type="text"
                value={whyNow}
                onChange={(e) => setWhyNow(e.target.value)}
                placeholder="One line your audience will read under the name"
                className={`${inputClass} mt-1`}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="sm" data-call-launch onClick={launch}>
              Open the request
            </Button>
            <button
              type="button"
              data-call-goto-guests
              onClick={() => onNavigate("guests")}
              className="text-xs font-medium text-dld-violet hover:underline"
            >
              See your board
            </button>
          </div>

          {studio.startedNominationIds.length > 0 && (
            <ul data-call-opened className="mt-4 space-y-2 border-t border-gray-100 pt-4 dark:border-white/5">
              {studio.guests
                .filter((g) => studio.startedNominationIds.includes(g.id))
                .map((g) => (
                  <li key={g.id} data-call-opened-row={g.id} className="flex flex-wrap items-center gap-3">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{g.name}</span>
                    <span className="font-mono rounded-full bg-dld-violet/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                      opened by you
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-gray-500 dark:text-gray-400">
                      {g.bio}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      {formatCount(g.votes)} votes
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </section>

      {/* 3 — Cross-podcast analytics */}
      <section className="space-y-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Across dLogos</span>
          <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            What other shows tried
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Moves from comparable shows, guests the whole platform is asking for, and clips you already have the
            tape for.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div data-peer-moves className={CARD}>
            <div className="flex items-center gap-2">
              <Megaphone aria-hidden className="h-4 w-4 text-dld-violet" />
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                Campaigns that worked
              </h4>
              <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
            </div>
            <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/5">
              {peerMoves.map((m) => (
                <li key={m.id} data-peer-move={m.id} className="py-3">
                  <div className="text-sm font-medium text-gray-900 dark:text-white">{m.show}</div>
                  <div className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">{m.move}</div>
                  <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">{m.outcome}</div>
                </li>
              ))}
            </ul>
          </div>

          <div data-hot-guests className={CARD}>
            <div className="flex items-center gap-2">
              <Flame aria-hidden className="h-4 w-4 text-[#947845] dark:text-[#FFCC5F]" />
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                Guests the platform is asking for
              </h4>
              <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
            </div>
            <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/5">
              {hotGuests.map((g) => (
                <li key={g.id} data-hot-guest={g.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-gray-900 dark:text-white">{g.name}</div>
                    <div className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                      {g.reason}
                    </div>
                  </div>
                  <span className="font-mono flex-shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {formatCount(g.votes)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">
              Votes counted across every show on dLogos, not on yours.
            </p>
          </div>
        </div>

        <div data-clip-ideas className={CARD}>
          <div className="flex items-center gap-2">
            <Scissors aria-hidden className="h-4 w-4 text-dld-violet" />
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              Clips you already have the tape for
            </h4>
            <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
          </div>
          <ul className="mt-3 space-y-3">
            {clipIdeas.map((c) => (
              <li
                key={c.id}
                data-clip-idea={c.id}
                className="rounded-lg border border-gray-200 p-3 dark:border-white/10"
              >
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-mono rounded-full bg-[#947845]/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                    {c.topic}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-gray-500 dark:text-gray-400">
                    {episodeTitle(c.episodeId)}
                  </span>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{c.caption}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  data-clip-idea-copy={c.id}
                  onClick={() => void copyText(c.caption, "Caption copied", "Post it with the clip.")}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy caption
                </Button>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Show names are real. What each one ran, and the platform-wide vote counts, are illustrative.
        </p>
      </section>
    </div>
  );
}
