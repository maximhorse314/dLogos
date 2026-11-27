"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { CountUpUsd } from "./CountUpUsd";
import { MilestoneLadder } from "./MilestoneLadder";
import { formatUsd } from "./potLogic";
import type { Beneficiary, Milestone, PotPairing } from "./types";
import type { PotState } from "./usePot";

interface PotSectionProps {
  pot: PotState;
  pairing: PotPairing;
  beneficiary: Beneficiary;
  milestones: Milestone[];
  windowLabel: string;
  onOpenPledge: () => void;
}

/**
 * The Pledges section ("pot" stays as internal shorthand only). Sharp on
 * purpose: the number, one short definition, the beneficiary card with a
 * face, the next rung, the CTA. Copy rules: short sentences, no em dashes.
 */
export function PotSection({ pot, pairing, beneficiary, milestones, windowLabel, onOpenPledge }: PotSectionProps) {
  const [howOpen, setHowOpen] = useState(false);
  const isEmpty = pot.backers.length === 0;
  const { ladder } = pot;

  const beneficiaryCard = (
    <div className="w-full max-w-xs flex-shrink-0 overflow-hidden rounded-2xl border border-emerald-500/30 bg-white shadow-lg dark:border-emerald-400/25 dark:bg-white/[0.03]">
      {beneficiary.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrlOr(beneficiary.imageUrl)}
          alt={beneficiary.name}
          className="h-32 w-full object-cover"
        />
      )}
      <div className="p-4">
        <div className="font-dm-sans text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">
          Beneficiary
        </div>
        <div className="font-author mt-1 text-base font-bold leading-snug text-gray-900 dark:text-white">
          {beneficiary.name}
        </div>
        <p className="font-dm-sans mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Funds {beneficiary.mission}. Receives every released dollar.
        </p>
        <span className="font-dm-sans mt-2.5 inline-block rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300">
          Chosen by the show
        </span>
      </div>
    </div>
  );

  return (
    <section
      id="pot"
      className="relative mt-12 scroll-mt-24 sm:mt-16 overflow-hidden rounded-3xl border border-amber-500/25 bg-gradient-to-b from-amber-50/70 via-white to-white p-6 shadow-xl dark:border-dld-gold3/25 dark:from-amber-400/[0.07] dark:via-dld-white/[0.02] dark:to-transparent dark:bg-gray-950 sm:p-10"
    >
      {isEmpty ? (
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-700 dark:text-dld-gold2">
              Pledges
            </div>
            <h2 className="font-author mt-2 text-3xl font-bold leading-tight text-gray-900 dark:text-white sm:text-4xl">
              Be the founding pledge.
            </h2>
            <p className="font-dm-sans mt-3 max-w-md text-[15px] leading-relaxed text-gray-600 dark:text-gray-300">
              One pledge opens the board. Yours carries the founding badge forever. Charged only if the
              episode happens. Otherwise nothing.
            </p>

            <div className="mt-6 max-w-md">
              <div className="font-dm-sans mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">
                What the crowd unlocks
              </div>
              <MilestoneLadder milestones={milestones} totalCents={0} />
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Button size="lg" onClick={onOpenPledge}>
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" /> Make the founding pledge
                </span>
              </Button>
              <span className="font-dm-sans text-xs text-gray-500">No charge today. No hold.</span>
            </div>
          </div>
          {beneficiaryCard}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-700 dark:text-dld-gold2">
                Pledges
              </div>
              <CountUpUsd
                cents={pot.totalCents}
                className="font-author mt-1 block bg-gradient-to-r from-amber-700 via-amber-600 to-yellow-700 bg-clip-text text-6xl font-black tabular-nums tracking-tight text-transparent dark:from-dld-gold1 dark:via-dld-gold2 dark:to-dld-gold3 sm:text-7xl"
              />
              <p className="font-dm-sans mt-3 max-w-md text-[15px] leading-relaxed text-gray-600 dark:text-gray-300">
                pledged to make this conversation happen. Charged only if the episode airs.{" "}
                <span className="font-semibold text-gray-900 dark:text-white">Otherwise nothing.</span>
              </p>

              <dl className="font-dm-sans mt-5 flex gap-8 text-sm">
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.14em] text-gray-500">Backers</dt>
                  <dd className="mt-0.5 text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                    {pot.backers.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.14em] text-gray-500">Biggest pledge</dt>
                  <dd className="mt-0.5 text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                    {formatUsd(pot.biggestPledgeCents, { compact: true })}
                  </dd>
                </div>
                {pot.myReceipt && (
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.14em] text-amber-700 dark:text-dld-gold2">
                      Your rank
                    </dt>
                    <dd className="mt-0.5 text-xl font-bold tabular-nums text-amber-700 dark:text-dld-gold2">
                      #{pot.myReceipt.rank}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {beneficiaryCard}
          </div>

          {/* Next rung: progress within the current milestone. */}
          <div className="mt-7">
            <div className="h-2.5 overflow-hidden rounded-full bg-gray-200/80 dark:bg-white/10">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 dark:from-dld-gold1 dark:via-dld-gold2 dark:to-dld-gold3"
                initial={false}
                animate={{ width: `${ladder.next ? ladder.progressPct : 100}%` }}
                transition={{ type: "spring", stiffness: 60, damping: 18 }}
              />
            </div>
            <div className="font-dm-sans mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[13px]">
              {ladder.next ? (
                <>
                  <span className="text-gray-600 dark:text-gray-300">
                    <span className="font-bold text-gray-900 dark:text-white">
                      Next: {formatUsd(ladder.next.thresholdCents, { compact: true })} · {ladder.next.name}.
                    </span>{" "}
                    {ladder.next.unlock}
                  </span>
                  {ladder.current && <span className="text-gray-500">{ladder.current.name} unlocked</span>}
                </>
              ) : (
                <span className="font-bold text-amber-700 dark:text-dld-gold2">
                  Ladder complete. Keep it climbing.
                </span>
              )}
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Button size="lg" onClick={onOpenPledge}>
              {pot.myReceipt ? "Pledge more" : "Add your pledge"}
            </Button>
            <button
              type="button"
              onClick={() => setHowOpen((v) => !v)}
              className="font-dm-sans inline-flex items-center gap-1 text-sm text-gray-500 underline-offset-4 hover:text-gray-900 hover:underline dark:hover:text-white"
              aria-expanded={howOpen}
            >
              How pledges work
              <ChevronDown className={`h-4 w-4 transition-transform ${howOpen ? "rotate-180" : ""}`} />
            </button>
          </div>

          <AnimatePresence initial={false}>
            {howOpen && (
              <motion.div
                key="how"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="overflow-hidden"
              >
                <div className="font-dm-sans mt-6 grid gap-4 border-t border-gray-200 pt-6 text-sm leading-relaxed text-gray-600 dark:border-white/10 dark:text-gray-300 sm:grid-cols-3">
                  <p>
                    <span className="font-semibold text-gray-900 dark:text-white">A funded offer.</span> Real
                    pledges from real cards. At milestones we take it to the show and publish what happened.
                  </p>
                  <p>
                    <span className="font-semibold text-gray-900 dark:text-white">Charged only if it happens.</span>{" "}
                    By {windowLabel}, or your commitment expires. Cancel anytime.
                  </p>
                  <p>
                    <span className="font-semibold text-gray-900 dark:text-white">Where it goes.</span> You direct
                    your contribution to {beneficiary.name.split(" ").slice(0, 2).join(" ")}; dLogos collects as
                    agent. Fee always shown separately.
                  </p>
                </div>
                <div className="mt-5 max-w-xl">
                  <MilestoneLadder milestones={milestones} totalCents={pot.totalCents} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </section>
  );
}
