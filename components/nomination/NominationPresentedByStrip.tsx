"use client";

import React from "react";
import Image from "next/image";
import { Crown } from "lucide-react";
import { imageUrlOr } from "@/lib/images/renderable";
import type { NominationSponsor } from "@/services/nominations";
import { tierOf, SPONSOR_TIER_PROMO } from "@/lib/nomination/sponsorTiers";

interface NominationPresentedByStripProps {
  sponsors: NominationSponsor[];
  /** Promo/pitch mode: show the open Gold slot instead of real sponsors. */
  promo?: boolean;
  className?: string;
}

/** Local /public assets render directly; external (admin-uploaded) logos are proxied. */
function resolveLogoSrc(url: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("/")) return url;
  return imageUrlOr(url);
}

// Gold gradient ring + dark inner panel — matches the v3 gold treatment used by
// avatars/cards, so the strip reads as premium rather than a flat banner.
const RING =
  "rounded-2xl bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[1.5px] shadow-[0_12px_40px_-20px_rgba(212,175,55,0.6)]";
const PANEL =
  "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[15px] bg-gradient-to-br from-amber-50 via-white to-amber-50/50 px-5 py-3.5 dark:bg-[#0b0b0d] dark:bg-none";

function Eyebrow() {
  return (
    <div className="flex items-center gap-2">
      <Crown className="h-4 w-4 text-dld-goldInk" />
      <span className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-[11px] font-bold uppercase tracking-[0.24em] text-transparent">
        Presented by
      </span>
    </div>
  );
}

/** Uniform white logo plate — consistent ring/shadow so the lineup looks curated. */
function SponsorPlate({ sponsor }: { sponsor: NominationSponsor }) {
  const logoSrc = resolveLogoSrc(sponsor.logo_url);
  const inner = (
    <span className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3 shadow-[0_1px_3px_rgba(0,0,0,0.1)] ring-1 ring-black/10 transition-shadow group-hover:shadow-md dark:ring-white/10">
      {logoSrc && (
        <Image
          src={logoSrc}
          alt={`${sponsor.name} logo`}
          width={20}
          height={20}
          loading="lazy"
          className="h-5 w-5 object-contain"
        />
      )}
      <span className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-neutral-900">
        {sponsor.name}
      </span>
    </span>
  );
  if (!sponsor.link) return inner;
  return (
    <a
      href={sponsor.link}
      target="_blank"
      rel="sponsored noopener noreferrer"
      title={sponsor.tagline ?? sponsor.name}
      className="group inline-flex transition-transform hover:-translate-y-[1px]"
    >
      {inner}
    </a>
  );
}

/**
 * Premium "Presented by" strip surfacing the top-tier (Gold) sponsors above the
 * fold.
 *
 * - Normal mode: real Gold sponsor logo plates (renders nothing if none).
 * - Promo mode: the open Gold/Presenting slot as a "YOUR BRAND" pitch with
 *   pricing, for sharing the page with prospective sponsors.
 */
export function NominationPresentedByStrip({
  sponsors,
  promo = false,
  className = "",
}: NominationPresentedByStripProps) {
  if (promo) {
    const g = SPONSOR_TIER_PROMO.gold;
    return (
      <section className={className} aria-label="Presenting sponsor — open slot">
        <div className="mb-1.5 flex items-center gap-2 px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-dld-goldInk">
          Gold · Presenting sponsor · {g.slots} slot{g.slots === 1 ? "" : "s"} available
        </div>
        <div className={RING}>
          <div className={PANEL}>
            <Eyebrow />
            <span className="flex items-center justify-center rounded-lg border-2 border-dashed border-dld-gold2/50 px-6 py-2 text-sm font-black uppercase tracking-[0.12em] text-neutral-400 dark:text-neutral-300">
              Your Brand
            </span>
          </div>
        </div>
      </section>
    );
  }

  const gold = sponsors.filter((s) => tierOf(s) === "gold");
  if (gold.length === 0) return null;

  return (
    <section className={className} aria-label="Presented by">
      <div className={RING}>
        <div className={PANEL}>
          <Eyebrow />
          <div className="flex flex-wrap items-center gap-2.5">
            {gold.map((s) => (
              <SponsorPlate key={s.id} sponsor={s} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
