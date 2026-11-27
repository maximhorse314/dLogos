"use client";

import React from "react";
import { Crown, Medal, Award } from "lucide-react";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselDots,
} from "@/components/ui/carousel";
import type { NominationSponsor } from "@/services/nominations";
import {
  groupSponsorsByTier,
  SPONSOR_TIERS,
  SPONSOR_TIER_ORDER,
  SPONSOR_TIER_PROMO,
  type SponsorTier,
} from "@/lib/nomination/sponsorTiers";
import { NominationSponsorChip } from "./NominationSponsorChip";

interface NominationSponsorsSectionProps {
  sponsors: NominationSponsor[];
  /** Admin heading override (from section config). */
  customTitle?: string;
  customSubtitle?: string;
  /** Promo/pitch mode: render open "YOUR BRAND" slots per tier instead of real sponsors. */
  promo?: boolean;
}

const TIER_META: Record<
  SponsorTier,
  { icon: React.ComponentType<{ className?: string }>; iconClass: string }
> = {
  gold: { icon: Crown, iconClass: "text-amber-500 dark:text-dld-goldInk" },
  silver: { icon: Medal, iconClass: "text-slate-400 dark:text-slate-300" },
  bronze: { icon: Award, iconClass: "text-amber-700 dark:text-amber-600/90" },
};

// A brand's accent can be near-black (e.g. Strike's #0A0A0A), which is invisible
// as a border on the dark card. Fall back to gold when the accent is too dark.
function commentBorderColor(accent: string | null): string {
  const gold = "#E3B341";
  if (!accent) return gold;
  const hex = accent.replace("#", "");
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luminance < 45) return gold;
  }
  return accent;
}

function SponsorComment({ sponsor }: { sponsor: NominationSponsor }) {
  if (!sponsor.comment) return null;
  return (
    <p
      className="mt-3 border-l-2 pl-3 text-sm italic leading-snug text-gray-600 dark:text-gray-300"
      style={{ borderColor: commentBorderColor(sponsor.accent_color) }}
    >
      {sponsor.comment}
    </p>
  );
}

function VisitLink({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`mt-auto inline-flex items-center gap-1 pt-3 ${
        small ? "text-[9px]" : "text-[10px]"
      } font-semibold uppercase tracking-[0.12em] text-amber-600 transition-colors group-hover:text-amber-700 dark:text-amber-300 dark:group-hover:text-amber-200`}
    >
      Visit site →
    </span>
  );
}

function cardLinkProps(sponsor: NominationSponsor) {
  return {
    href: sponsor.link ?? undefined,
    target: sponsor.link ? "_blank" : undefined,
    rel: sponsor.link ? "sponsored noopener noreferrer" : undefined,
  };
}

/** Premium gold card with the dLogos gold gradient ring. */
function GoldCard({ sponsor }: { sponsor: NominationSponsor }) {
  return (
    <a
      {...cardLinkProps(sponsor)}
      className="group block rounded-xl bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] transition-shadow hover:shadow-lg hover:shadow-amber-500/20"
    >
      <div className="flex h-full flex-col rounded-[10px] bg-white p-5 dark:bg-gray-950">
        <NominationSponsorChip sponsor={sponsor} size="lg" asLink={false} />
        <p className="mt-3 text-base font-semibold text-gray-900 dark:text-white">{sponsor.name}</p>
        {sponsor.tagline && (
          <p className="mt-0.5 text-sm leading-snug text-gray-600 dark:text-gray-300">
            {sponsor.tagline}
          </p>
        )}
        <SponsorComment sponsor={sponsor} />
        <VisitLink />
      </div>
    </a>
  );
}

/** Silver card — ~10% more compact than gold (smaller padding + logo). */
function SilverCard({ sponsor }: { sponsor: NominationSponsor }) {
  return (
    <a
      {...cardLinkProps(sponsor)}
      className="group flex h-full flex-col rounded-xl border border-gray-200 bg-white/60 p-4 transition hover:border-amber-400/50 hover:shadow-md dark:border-white/10 dark:bg-white/[0.02]"
    >
      <NominationSponsorChip sponsor={sponsor} size="md" asLink={false} />
      <p className="mt-2.5 text-sm font-semibold text-gray-900 dark:text-white">{sponsor.name}</p>
      {sponsor.tagline && (
        <p className="mt-0.5 text-[13px] leading-snug text-gray-600 dark:text-gray-300">
          {sponsor.tagline}
        </p>
      )}
      <SponsorComment sponsor={sponsor} />
      <VisitLink />
    </a>
  );
}

/** Bronze card — ~15% more compact, logo + name only (no descriptions). */
function BronzeCard({ sponsor }: { sponsor: NominationSponsor }) {
  return (
    <a
      {...cardLinkProps(sponsor)}
      className="group flex h-full flex-col items-start rounded-xl border border-gray-200 bg-white/60 p-3 transition hover:border-amber-400/50 hover:shadow-md dark:border-white/10 dark:bg-white/[0.02]"
    >
      <NominationSponsorChip sponsor={sponsor} size="sm" asLink={false} />
      <p className="mt-2 text-[13px] font-semibold text-gray-900 dark:text-white">{sponsor.name}</p>
      <VisitLink small />
    </a>
  );
}

function TierLabel({ tier }: { tier: SponsorTier }) {
  const meta = TIER_META[tier];
  const Icon = meta.icon;
  return (
    <div className={`mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] ${meta.iconClass}`}>
      <Icon className="h-3.5 w-3.5" />
      {SPONSOR_TIERS[tier].label}
    </div>
  );
}

/** Bronze tier is a logo carousel (2/3/4 per view, dots when it overflows). */
function BronzeCarousel({ items }: { items: React.ReactNode[] }) {
  return (
    <Carousel
      opts={{ align: "start" }}
      slidesToShow={2}
      slidesToScroll={1}
      responsive={{
        sm: { slidesToShow: 3, slidesToScroll: 1 },
        lg: { slidesToShow: 4, slidesToScroll: 1 },
      }}
      className="w-full"
    >
      <CarouselContent className="-ml-3">
        {items.map((node, i) => (
          <CarouselItem key={i} className="pl-3">
            {node}
          </CarouselItem>
        ))}
      </CarouselContent>
      {items.length > 4 && (
        <CarouselDots
          className="flex justify-center mt-4 space-x-2"
          activeClassName="bg-dld-gold2 scale-125"
          inactiveClassName="bg-gray-300 hover:bg-gray-400 dark:bg-white/30 dark:hover:bg-white/50 w-2 h-2"
          maxDots={6}
          slideCount={items.length}
        />
      )}
    </Carousel>
  );
}

// ---------------------------------------------------------------------------
// Promo ("pitch") placeholders — same card shells as the real tiers, with an
// open "YOUR BRAND" slot + tier pricing/CTA, for sharing with prospects.
// ---------------------------------------------------------------------------

const PLATE_HEIGHT: Record<"sm" | "md" | "lg", string> = {
  sm: "h-7",
  md: "h-10",
  lg: "h-14",
};

function YourBrandPlate({ size }: { size: "sm" | "md" | "lg" }) {
  return (
    <span
      className={`inline-flex w-full max-w-[200px] items-center justify-center rounded-lg border-2 border-dashed border-gray-300 px-4 text-[11px] font-black uppercase tracking-[0.14em] text-gray-400 dark:border-white/20 dark:text-gray-500 ${PLATE_HEIGHT[size]}`}
    >
      Your Brand
    </span>
  );
}

function PromoCta({ label }: { label: string }) {
  return (
    <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-600 dark:text-amber-300">
      + {label}
    </span>
  );
}

function GoldPlaceholder() {
  const p = SPONSOR_TIER_PROMO.gold;
  return (
    <div className="rounded-xl bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
      <div className="flex h-full flex-col rounded-[10px] bg-white p-5 dark:bg-gray-950">
        <YourBrandPlate size="lg" />
        <p className="mt-3 text-base font-semibold text-gray-900 dark:text-white">{p.pitchLabel}</p>
        <PromoCta label={p.cta} />
      </div>
    </div>
  );
}

function SilverPlaceholder() {
  const p = SPONSOR_TIER_PROMO.silver;
  return (
    <div className="flex h-full flex-col rounded-xl border border-gray-200 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.02]">
      <YourBrandPlate size="md" />
      <p className="mt-2.5 text-sm font-semibold text-gray-900 dark:text-white">{p.pitchLabel}</p>
      <PromoCta label={p.cta} />
    </div>
  );
}

function BronzePlaceholder() {
  return (
    <div className="flex h-full flex-col items-start rounded-xl border border-gray-200 bg-white/60 p-3 dark:border-white/10 dark:bg-white/[0.02]">
      <YourBrandPlate size="sm" />
    </div>
  );
}

function TierBlock({ tier, sponsors }: { tier: SponsorTier; sponsors: NominationSponsor[] }) {
  return (
    <div>
      <TierLabel tier={tier} />
      {tier === "gold" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {sponsors.map((s) => (
            <GoldCard key={s.id} sponsor={s} />
          ))}
        </div>
      )}
      {tier === "silver" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sponsors.map((s) => (
            <SilverCard key={s.id} sponsor={s} />
          ))}
        </div>
      )}
      {tier === "bronze" && (
        <BronzeCarousel items={sponsors.map((s) => <BronzeCard key={s.id} sponsor={s} />)} />
      )}
    </div>
  );
}

function PromoTierBlock({ tier }: { tier: SponsorTier }) {
  const slots = Array.from({ length: SPONSOR_TIER_PROMO[tier].slots });
  return (
    <div>
      <TierLabel tier={tier} />
      {tier === "gold" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {slots.map((_, i) => (
            <GoldPlaceholder key={i} />
          ))}
        </div>
      )}
      {tier === "silver" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {slots.map((_, i) => (
            <SilverPlaceholder key={i} />
          ))}
        </div>
      )}
      {tier === "bronze" && (
        <BronzeCarousel items={slots.map((_, i) => <BronzePlaceholder key={i} />)} />
      )}
    </div>
  );
}

/**
 * Tiered "Campaign Made Possible By" section. Gold = prominent gold-ring cards,
 * Silver = compact cards with descriptions, Bronze = logo-only carousel.
 *
 * In `promo` mode it renders the same tiered shells as open "YOUR BRAND" slots
 * (with pricing + CTAs) so the page can be shared with prospective sponsors.
 * Renders nothing when there are no sponsors and not in promo mode.
 */
export function NominationSponsorsSection({
  sponsors,
  customTitle,
  customSubtitle,
  promo = false,
}: NominationSponsorsSectionProps) {
  if (!promo && sponsors.length === 0) return null;
  const groups = promo ? [] : groupSponsorsByTier(sponsors);

  return (
    <div className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
      <V3SectionHeader
        title={customTitle ?? "Campaign Made Possible By"}
        subtitle={customSubtitle ?? "Brands standing behind this conversation."}
      >
        <div className="mt-4 space-y-8">
          {promo
            ? SPONSOR_TIER_ORDER.map((tier) => <PromoTierBlock key={tier} tier={tier} />)
            : groups.map((g) => <TierBlock key={g.tier} tier={g.tier} sponsors={g.sponsors} />)}
        </div>
      </V3SectionHeader>
    </div>
  );
}
