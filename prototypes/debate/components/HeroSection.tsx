"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import type { DebateData } from "./types";
import { SideRingAvatar } from "./SideRingAvatar";
import { LightningIntro } from "./LightningIntro";
import { BeneficiaryModal } from "./BeneficiaryModal";

interface HeroSectionProps {
  data: DebateData;
}

function followersLabel(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return `${n}`;
}

export function HeroSection({ data }: HeroSectionProps) {
  const { motion, speakerA, speakerB, beneficiary, payout } = data;
  const [beneficiaryOpen, setBeneficiaryOpen] = useState(false);
  return (
    <section className="relative px-6 py-12 text-center">
      <LightningIntro />
      {/* Motion — the page's largest single element */}
      <h1 className="font-author mx-auto max-w-4xl text-4xl font-bold leading-[1.05] tracking-tight text-neutral-900 dark:text-white sm:text-5xl lg:text-6xl">
        {motion}
      </h1>

      {/* Tale of the tape */}
      <div className="mt-10 flex items-center justify-center gap-6 sm:gap-10">
        {/* Speaker A — red corner */}
        <div className="flex max-w-[260px] flex-col items-center">
          <SideRingAvatar side="A" src={speakerA.image} alt={speakerA.name} size={180} />
          <div className="mt-5 text-xl font-bold text-neutral-900 dark:text-white">{speakerA.name}</div>
          <div className="mt-1 text-sm leading-snug text-neutral-600 dark:text-neutral-400">
            {speakerA.stance}
          </div>
          <div className="mt-2 text-xs text-neutral-500 dark:text-neutral-600">
            {speakerA.handle} · {followersLabel(speakerA.followers)}
          </div>
        </div>

        {/* VS centerpiece — stamps in after the lightning strike */}
        <div
          className="dld-vs-stamp font-author select-none text-5xl font-black italic text-amber-400 sm:text-6xl"
          style={{ textShadow: "0 0 28px rgba(251,191,36,0.4)" }}
        >
          VS
          <style jsx>{`
            .dld-vs-stamp {
              animation: dld-vs-in 600ms cubic-bezier(0.18, 0.8, 0.32, 1.2) both;
              animation-delay: 580ms;
            }
            @keyframes dld-vs-in {
              0%   { transform: scale(0.4); opacity: 0; filter: blur(6px); }
              60%  { transform: scale(1.25); opacity: 1; filter: blur(0); }
              100% { transform: scale(1);    opacity: 1; }
            }
            @media (prefers-reduced-motion: reduce) {
              .dld-vs-stamp { animation: none; }
            }
          `}</style>
        </div>

        {/* Speaker B — blue corner */}
        <div className="flex max-w-[260px] flex-col items-center">
          <SideRingAvatar side="B" src={speakerB.image} alt={speakerB.name} size={180} />
          <div className="mt-5 text-xl font-bold text-neutral-900 dark:text-white">{speakerB.name}</div>
          <div className="mt-1 text-sm leading-snug text-neutral-600 dark:text-neutral-400">
            {speakerB.stance}
          </div>
          <div className="mt-2 text-xs text-neutral-500 dark:text-neutral-600">
            {speakerB.handle} · {followersLabel(speakerB.followers)}
          </div>
        </div>
      </div>

      {/* Beneficiary pill — opens the BeneficiaryModal */}
      <button
        type="button"
        onClick={() => setBeneficiaryOpen(true)}
        className="mt-8 inline-flex items-center gap-2 rounded-full border border-amber-400 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-600 transition hover:bg-amber-100 dark:bg-neutral-900 dark:text-amber-400 dark:hover:bg-amber-400/10"
      >
        <Star className="h-3 w-3" aria-hidden />
        Raising for · {beneficiary.name}
      </button>

      <BeneficiaryModal
        beneficiary={beneficiary}
        payout={payout}
        open={beneficiaryOpen}
        onClose={() => setBeneficiaryOpen(false)}
      />
    </section>
  );
}
