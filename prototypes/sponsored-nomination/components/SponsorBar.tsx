"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import type { SponsoredNominationData } from "./types";
import { SponsorWordmark } from "./SponsorWordmark";

interface SponsorBarProps {
  data: SponsoredNominationData;
  variant: "top" | "bottom";
}

/** Slim full-bleed bar with sponsor wordmarks. Top variant is the "presented
 *  by" strip above the hero; bottom variant is a more compact thank-you row. */
export function SponsorBar({ data, variant }: SponsorBarProps) {
  const isTop = variant === "top";
  const eyebrow = isTop ? "Presented by" : "Sponsors making this happen";
  return (
    <section
      className={`relative w-full border-y border-amber-400/20 bg-gradient-to-r from-amber-500/[0.06] via-transparent to-amber-500/[0.06] px-4 py-3 ${
        isTop ? "border-t-0" : ""
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:justify-between">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-700 dark:text-amber-300">
          <Sparkles className="h-3 w-3" />
          {eyebrow}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {data.sponsors.map((s) => (
            <SponsorWordmark key={s.id} sponsor={s} size="sm" />
          ))}
        </div>
      </div>
    </section>
  );
}
