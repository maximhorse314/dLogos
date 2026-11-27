"use client";

import React from "react";
import { Crown, Star } from "lucide-react";
import type { SponsoredNominationData, SponsorBrand, SponsorTier } from "./types";
import { SponsorWordmark } from "./SponsorWordmark";

interface SponsorsRowSectionProps {
  data: SponsoredNominationData;
}

const TIER_META: Record<SponsorTier, { label: string; icon: React.ComponentType<{ className?: string }>; accent: string }> = {
  presenting: {
    label: "Presenting sponsor",
    icon: Crown,
    accent: "text-amber-600 dark:text-amber-300",
  },
  premier: {
    label: "Premier sponsors",
    icon: Star,
    accent: "text-violet-600 dark:text-violet-300",
  },
  supporting: {
    label: "Supporting sponsors",
    icon: Star,
    accent: "text-teal-600 dark:text-teal-300",
  },
};

function SponsorCard({ sponsor }: { sponsor: SponsorBrand }) {
  return (
    <a
      href={sponsor.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col rounded-xl border border-neutral-200 bg-white/60 p-5 transition hover:border-amber-400/60 hover:shadow-lg hover:shadow-amber-500/10 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <SponsorWordmark sponsor={sponsor} size="md" asLink={false} />
      {sponsor.tagline && (
        <p className="mt-3 text-sm leading-snug text-neutral-700 dark:text-neutral-200">{sponsor.tagline}</p>
      )}
      {sponsor.pledge && (
        <p className="mt-2 text-xs leading-relaxed text-neutral-500">{sponsor.pledge}</p>
      )}
      <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-600 transition-colors group-hover:text-amber-700 dark:text-amber-300 dark:group-hover:text-amber-200">
        Visit site →
      </span>
    </a>
  );
}

function TierBlock({ sponsors, tier }: { sponsors: SponsorBrand[]; tier: SponsorTier }) {
  if (sponsors.length === 0) return null;
  const meta = TIER_META[tier];
  const Icon = meta.icon;
  const cols = tier === "presenting" ? "lg:grid-cols-1" : tier === "premier" ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <div>
      <div className={`mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] ${meta.accent}`}>
        <Icon className="h-3.5 w-3.5" />
        {meta.label}
      </div>
      <div className={`grid grid-cols-1 gap-3 ${cols}`}>
        {sponsors.map((s) => (
          <SponsorCard key={s.id} sponsor={s} />
        ))}
      </div>
    </div>
  );
}

export function SponsorsRowSection({ data }: SponsorsRowSectionProps) {
  const presenting = data.sponsors.filter((s) => s.tier === "presenting");
  const premier = data.sponsors.filter((s) => s.tier === "premier");
  const supporting = data.sponsors.filter((s) => s.tier === "supporting");

  return (
    <section className="border-t border-neutral-200 px-6 py-12 dark:border-neutral-900">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 text-center">
          <div className="text-xs uppercase tracking-[0.16em] text-neutral-500">The sponsors</div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
            Brands standing behind this conversation.
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-neutral-500">
            Sponsors fund part of the appearance pot in exchange for permanent placement on this page, in the share card, and in the show-notes credit when the episode drops.
          </p>
        </div>
        <div className="space-y-8">
          <TierBlock sponsors={presenting} tier="presenting" />
          <TierBlock sponsors={premier} tier="premier" />
          <TierBlock sponsors={supporting} tier="supporting" />
        </div>
      </div>
    </section>
  );
}
