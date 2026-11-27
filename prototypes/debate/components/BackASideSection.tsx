"use client";

import React, { useState } from "react";
import { Lock } from "lucide-react";
import type { DebateData, Side } from "./types";
import { estimateReturn, sideGradient } from "./sideTokens";
import { BoostStakePanel } from "./BoostStakePanel";

interface BackASideSectionProps {
  data: DebateData;
  committedSide: Side | null;
  onConfirmStake: (side: Side, amountUsd: number) => void;
}

function SideCta({
  data,
  side,
  onClick,
}: {
  data: DebateData;
  side: Side;
  onClick: () => void;
}) {
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const gradient = sideGradient(side);
  const potUsdA = data.potCentsA / 100;
  const potUsdB = data.potCentsB / 100;
  const estimated = estimateReturn({
    stakeUsd: 25,
    pickedSide: side,
    potUsdA,
    potUsdB,
    winnersPct: data.payout.winnersPct,
  });

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex-1 rounded-2xl px-6 py-7 text-center text-white shadow-lg transition hover:brightness-110"
      style={{
        background: gradient,
        boxShadow:
          side === "A"
            ? "0 8px 32px rgba(225,29,72,0.4)"
            : "0 8px 32px rgba(37,99,235,0.4)",
      }}
    >
      <div className="text-xl font-extrabold sm:text-2xl">Back {speaker.name.split(" ")[0]}</div>
      <div className="mt-1.5 text-xs font-medium opacity-90">
        $25 stake · est. return ~${estimated} if {speaker.name.split(" ")[0]} wins
      </div>
    </button>
  );
}

function LockedCard({
  data,
  side,
  onAddMore,
}: {
  data: DebateData;
  side: Side;
  onAddMore: () => void;
}) {
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const otherSpeaker = side === "A" ? data.speakerB : data.speakerA;
  const gradient = sideGradient(side);

  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <div
        className="flex-1 rounded-2xl px-6 py-7 text-white"
        style={{ background: gradient, boxShadow: "0 8px 32px rgba(0,0,0,0.4)" }}
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] opacity-90">
          <Lock className="h-3 w-3" />
          Locked in for {speaker.name.split(" ")[0]}
        </div>
        <div className="mt-2 text-xl font-extrabold">
          You&apos;re backing {speaker.name}.
        </div>
        <button
          type="button"
          onClick={onAddMore}
          className="mt-4 inline-flex rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold backdrop-blur hover:bg-white/25"
        >
          + Add more
        </button>
      </div>
      <div className="flex-1 cursor-not-allowed rounded-2xl border border-neutral-200 bg-neutral-100 px-6 py-7 text-center opacity-60 dark:border-neutral-800 dark:bg-neutral-900/40">
        <div className="text-base font-semibold text-neutral-600 dark:text-neutral-400">
          {otherSpeaker.name.split(" ")[0]} side locked — can&apos;t switch sides
        </div>
      </div>
    </div>
  );
}

export function BackASideSection({ data, committedSide, onConfirmStake }: BackASideSectionProps) {
  const [openPanelSide, setOpenPanelSide] = useState<Side | null>(null);

  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">Pick your corner</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        Put your money where your mind is.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        One side only — once you back, you&apos;re locked in. Win, and you take a share of the other side&apos;s pot.
      </p>

      <div className="mt-6">
        {openPanelSide ? (
          <BoostStakePanel
            data={data}
            side={openPanelSide}
            onConfirm={(amountUsd) => {
              onConfirmStake(openPanelSide, amountUsd);
              setOpenPanelSide(null);
            }}
            onCancel={() => setOpenPanelSide(null)}
          />
        ) : committedSide ? (
          <LockedCard data={data} side={committedSide} onAddMore={() => setOpenPanelSide(committedSide)} />
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row">
            <SideCta data={data} side="A" onClick={() => setOpenPanelSide("A")} />
            <SideCta data={data} side="B" onClick={() => setOpenPanelSide("B")} />
          </div>
        )}
      </div>
    </section>
  );
}
