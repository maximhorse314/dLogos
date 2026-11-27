"use client";

import React, { useState } from "react";
import type { TopicData, TopicSponsor, TopicSponsorTier } from "./types";

interface TopicSponsorsSectionProps {
  data: TopicData;
  /**
   * Which part to render:
   *  - "presenting" — the compact gold "presenting sponsor" banner (used at the
   *    very top of the page, above the topic hero/tags)
   *  - "tiers" — the full "Topic sponsored by" block listing every tier
   *  - "all" — both (default)
   */
  section?: "presenting" | "tiers" | "all";
}

const TIER_ORDER: TopicSponsorTier[] = ["gold", "silver", "bronze"];

const TIER_META: Record<TopicSponsorTier, { label: string; dot: string }> = {
  gold: { label: "Gold", dot: "bg-dld-gold2" },
  silver: { label: "Silver", dot: "bg-neutral-400" },
  bronze: { label: "Bronze", dot: "bg-amber-700" },
};

/** Logo on a white chip; falls back to an accent-colored wordmark if the
 *  logo is missing or fails to load (mirrors NominationSponsorChip). */
function SponsorLogo({ sponsor, heightClass }: { sponsor: TopicSponsor; heightClass: string }) {
  const [broken, setBroken] = useState(false);
  if (sponsor.logoUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={sponsor.logoUrl}
        alt={sponsor.name}
        onError={() => setBroken(true)}
        className={`${heightClass} w-auto object-contain`}
      />
    );
  }
  return (
    <span className="text-sm font-bold tracking-tight" style={{ color: sponsor.accentColor ?? "#111827" }}>
      {sponsor.name}
    </span>
  );
}

function MaybeLink({
  href,
  className,
  children,
}: {
  href?: string;
  className?: string;
  children: React.ReactNode;
}) {
  if (!href) return <div className={className}>{children}</div>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

function TierLabel({ tier }: { tier: TopicSponsorTier }) {
  const m = TIER_META[tier];
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400">
        {m.label} sponsors
      </span>
    </div>
  );
}

/** Prominent presenting-sponsor treatment — gold gradient ring, logo, copy. */
function GoldShowcaseCard({ sponsor }: { sponsor: TopicSponsor }) {
  return (
    <MaybeLink
      href={sponsor.link}
      className="group block rounded-2xl bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md shadow-dld-gold2/15 transition-shadow hover:shadow-lg hover:shadow-dld-gold2/25"
    >
      <div className="flex h-full flex-col rounded-[14px] bg-white p-5 dark:bg-neutral-950">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-20 flex-shrink-0 items-center justify-center rounded-lg bg-white p-2 shadow-sm ring-1 ring-neutral-200 dark:ring-neutral-800">
            <SponsorLogo sponsor={sponsor} heightClass="h-8" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-neutral-900 dark:text-white">{sponsor.name}</div>
            {sponsor.tagline && (
              <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-neutral-500 dark:text-neutral-400">
                {sponsor.tagline}
              </p>
            )}
          </div>
        </div>
        {sponsor.comment && (
          <p className="mt-4 border-t border-neutral-100 pt-3 text-xs leading-relaxed text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
            {sponsor.comment}
          </p>
        )}
      </div>
    </MaybeLink>
  );
}

/** Medium card for the "all tiers" gold + silver rows. */
function TierCard({ sponsor }: { sponsor: TopicSponsor }) {
  return (
    <MaybeLink
      href={sponsor.link}
      className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3 transition hover:border-neutral-300 hover:shadow-sm dark:border-neutral-800 dark:bg-neutral-900/40 dark:hover:border-neutral-700"
    >
      <div className="flex h-11 w-16 flex-shrink-0 items-center justify-center rounded-md bg-white p-1.5 ring-1 ring-neutral-200 dark:ring-neutral-800">
        <SponsorLogo sponsor={sponsor} heightClass="h-6" />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-semibold text-neutral-900 dark:text-white">{sponsor.name}</div>
        {sponsor.tagline && (
          <p className="line-clamp-1 text-[11px] text-neutral-500 dark:text-neutral-400">{sponsor.tagline}</p>
        )}
      </div>
    </MaybeLink>
  );
}

/** Compact logo chip for the bronze row. */
function BronzeChip({ sponsor }: { sponsor: TopicSponsor }) {
  return (
    <MaybeLink
      href={sponsor.link}
      className="flex h-11 items-center justify-center rounded-lg border border-neutral-200 bg-white px-4 transition hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900/40 dark:hover:border-neutral-700"
    >
      <SponsorLogo sponsor={sponsor} heightClass="h-5" />
    </MaybeLink>
  );
}

function TierBlock({ tier, sponsors }: { tier: TopicSponsorTier; sponsors: TopicSponsor[] }) {
  if (sponsors.length === 0) return null;
  return (
    <div>
      <TierLabel tier={tier} />
      {tier === "bronze" ? (
        <div className="flex flex-wrap gap-2.5">
          {sponsors.map((s) => (
            <BronzeChip key={s.id} sponsor={s} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sponsors.map((s) => (
            <TierCard key={s.id} sponsor={s} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Compact gold "presenting sponsor" banner — sits at the very top of the
 *  page, above the topic hero/tags. Renders nothing without gold sponsors. */
function PresentingBanner({ sponsors }: { sponsors: TopicSponsor[] }) {
  const gold = sponsors.filter((s) => s.tier === "gold");
  if (gold.length === 0) return null;
  return (
    <section className="border-b border-neutral-200 px-6 pb-7 pt-8 dark:border-neutral-900">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="inline-flex items-center gap-2 rounded-full border border-dld-gold2/30 bg-gradient-to-br from-dld-gold1/15 via-dld-gold2/10 to-dld-gold3/15 px-3 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-dld-gold2" />
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-dld-gold2">
            Presenting sponsor
          </span>
        </div>
        <span className="text-sm text-neutral-500">
          This conversation is presented by the Bitcoin economy.
        </span>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {gold.map((s) => (
          <GoldShowcaseCard key={s.id} sponsor={s} />
        ))}
      </div>
    </section>
  );
}

/** Full "Topic sponsored by" block — every tier (gold/silver/bronze). */
function TiersSection({ sponsors }: { sponsors: TopicSponsor[] }) {
  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        Topic sponsored by
      </div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        Every brand standing behind it.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Gold, silver, and bronze backers across the campaign.
      </p>
      <div className="mt-5 space-y-8">
        {TIER_ORDER.map((tier) => (
          <TierBlock key={tier} tier={tier} sponsors={sponsors.filter((s) => s.tier === tier)} />
        ))}
      </div>
    </section>
  );
}

/**
 * Sponsors for the topic page, split so each part can be placed independently:
 *  - section="presenting" → compact gold banner (rendered at the very top)
 *  - section="tiers" → full "Topic sponsored by" block (rendered near the bottom)
 *  - section="all" → both, stacked (default)
 * Renders nothing on topics without sponsors.
 */
export function TopicSponsorsSection({ data, section = "all" }: TopicSponsorsSectionProps) {
  const sponsors = data.sponsors ?? [];
  if (sponsors.length === 0) return null;

  if (section === "presenting") return <PresentingBanner sponsors={sponsors} />;
  if (section === "tiers") return <TiersSection sponsors={sponsors} />;
  return (
    <>
      <PresentingBanner sponsors={sponsors} />
      <TiersSection sponsors={sponsors} />
    </>
  );
}
