import { Fragment } from "react";
import Image from "next/image";
import { Award, Crown, Medal } from "lucide-react";
import type { NominationSponsor } from "@/services/nominations";
import {
  groupSponsorsByTier,
  SPONSOR_TIERS,
  SPONSOR_TIER_ORDER,
  SPONSOR_TIER_PROMO,
  type SponsorTier,
} from "@/lib/nomination/sponsorTiers";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import type { EntitySectionProps } from "../../_lib/sectionTypes";
import { CarouselDotsStrip, CarouselRoot, CarouselSlide, CarouselTrack } from "./scrollCarousel";
import s from "./SponsorsSection.module.css";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * "Campaign Made Possible By" — the server copy of
 * `components/nomination/NominationSponsorsSection.tsx` (+ `NominationSponsorChip`,
 * copied below because the original is a "use client" module). Collapsible
 * via SectionShell's CSS checkbox; the bronze Embla carousel is a scroll-snap
 * track. `promo` renders the open "YOUR BRAND" slots (the original's `?promo=1`; the
 * registry renders both and `PageEffects` shows the one the query string names).
 * The cards' repeated class strings live in `SponsorsSection.module.css`.
 */
export async function SponsorsSection({ model, promo = false }: EntitySectionProps & { promo?: boolean }) {
  const sponsors = (model.core.sponsors ?? []) as NominationSponsor[];
  if (!promo && sponsors.length === 0) return null;
  const groups = promo ? [] : groupSponsorsByTier(sponsors);

  return (
    <SectionShell
      title={model.titleFor("sponsor") ?? "Campaign Made Possible By"}
      subtitle={model.subtitleFor("sponsor") ?? "Brands standing behind this conversation."}
      stuckTitle="default"
      collapsible
    >
      <div className="mt-4 space-y-8">
        {promo
          ? SPONSOR_TIER_ORDER.map((tier) => <PromoTierBlock key={tier} tier={tier} />)
          : groups.map((g) => <TierBlock key={g.tier} tier={g.tier} sponsors={g.sponsors} />)}
      </div>
    </SectionShell>
  );
}

// ─── Chip (server copy of NominationSponsorChip, asLink={false} only) ───────

type ChipSize = "sm" | "md" | "lg";

const LOGO_PX: Record<ChipSize, number> = { sm: 28, md: 40, lg: 56 };
// The short per-size utilities stay inline (a module class name would be longer);
// none of them overlaps a property of the module base class they sit next to.
const CHIP_BOX: Record<ChipSize, string> = { sm: "h-7 px-2 py-1", md: "h-10 px-3 py-1.5", lg: "h-14 px-4 py-2" };
const WORDMARK_TEXT: Record<ChipSize, string> = {
  sm: "text-[11px] tracking-[0.16em]",
  md: "text-sm tracking-[0.14em]",
  lg: "text-lg tracking-[0.12em]",
};
const NAME_LABEL: Record<ChipSize, string> = {
  sm: "text-[9px] tracking-[0.12em]",
  md: "text-[10px] tracking-[0.12em]",
  lg: "text-xs tracking-[0.12em]",
};

function resolveLogoSrc(url: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("/")) return url;
  return imageUrlOr(url);
}

function SponsorChip({ sponsor, size }: { sponsor: NominationSponsor; size: ChipSize }) {
  const logoSrc = resolveLogoSrc(sponsor.logo_url);
  const meta = sponsor.metadata ?? {};
  const bgColor = (meta["bg_color"] as string | undefined) ?? sponsor.accent_color ?? "#0A0A0A";
  const fgColor = (meta["fg_color"] as string | undefined) ?? "#FFFFFF";
  const border = sponsor.accent_color ? `1px solid ${sponsor.accent_color}` : "1px solid rgba(0,0,0,0.08)";

  return logoSrc ? (
    <span
      className={`${s.logoChip} ${CHIP_BOX[size]}`}
      style={{ border }}
    >
      <Image
        src={logoSrc}
        alt={`${sponsor.name} logo`}
        width={LOGO_PX[size]}
        height={LOGO_PX[size]}
        loading="lazy"
        className={s.logoImg}
      />
      <span className={`${s.chipName} ${NAME_LABEL[size]}`}>
        {sponsor.name}
      </span>
    </span>
  ) : (
    <span
      className={`${s.wordmark} ${CHIP_BOX[size]} ${WORDMARK_TEXT[size]}`}
      style={{ background: bgColor, color: fgColor, border }}
    >
      {sponsor.name}
    </span>
  );
}

// ─── Cards ──────────────────────────────────────────────────────────────────

const TIER_META: Record<SponsorTier, { icon: React.ComponentType<{ className?: string }>; iconClass: string }> = {
  gold: { icon: Crown, iconClass: "text-amber-500 dark:text-dld-goldInk" },
  silver: { icon: Medal, iconClass: "text-slate-400 dark:text-slate-300" },
  bronze: { icon: Award, iconClass: "text-amber-700 dark:text-amber-600/90" },
};

// A near-black accent vanishes as a border on the dark card; fall back to gold.
function commentBorderColor(accent: string | null): string {
  const gold = "#E3B341";
  if (!accent) return gold;
  const hex = accent.replace("#", "");
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if (0.2126 * r + 0.7152 * g + 0.0722 * b < 45) return gold;
  }
  return accent;
}

function SponsorComment({ sponsor }: { sponsor: NominationSponsor }) {
  if (!sponsor.comment) return null;
  return (
    <p
      className={s.comment}
      style={{ borderColor: commentBorderColor(sponsor.accent_color) }}
    >
      {sponsor.comment}
    </p>
  );
}

function VisitLink({ small = false }: { small?: boolean }) {
  return (
    <span className={`${s.visit} ${small ? "text-[9px]" : "text-[10px]"}`}>Visit site →</span>
  );
}

function cardLinkProps(sponsor: NominationSponsor) {
  return {
    href: sponsor.link ?? undefined,
    target: sponsor.link ? "_blank" : undefined,
    rel: sponsor.link ? "sponsored noopener noreferrer" : undefined,
  };
}

function GoldCard({ sponsor }: { sponsor: NominationSponsor }) {
  return (
    <a
      {...cardLinkProps(sponsor)}
      className={s.goldCard}
    >
      <div className={s.goldInner}>
        <SponsorChip sponsor={sponsor} size="lg" />
        <p className={s.goldName}>{sponsor.name}</p>
        {sponsor.tagline && <p className={s.goldTagline}>{sponsor.tagline}</p>}
        <SponsorComment sponsor={sponsor} />
        <VisitLink />
      </div>
    </a>
  );
}

function SilverCard({ sponsor }: { sponsor: NominationSponsor }) {
  return (
    <a
      {...cardLinkProps(sponsor)}
      className={s.silverCard}
    >
      <SponsorChip sponsor={sponsor} size="md" />
      <p className={s.silverName}>{sponsor.name}</p>
      {sponsor.tagline && <p className={s.silverTagline}>{sponsor.tagline}</p>}
      <SponsorComment sponsor={sponsor} />
      <VisitLink />
    </a>
  );
}

// `.bronzeCard` carries `snap-start`, the scroll-snap stand-in's alignment hook (see scrollCarousel).
function BronzeCard({ sponsor }: { sponsor: NominationSponsor }) {
  return (
    <a
      {...cardLinkProps(sponsor)}
      className={s.bronzeCard}
    >
      <SponsorChip sponsor={sponsor} size="sm" />
      <p className={s.bronzeName}>{sponsor.name}</p>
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

/** Bronze logo carousel: 2 / sm:3 / lg:4 per view, dots past 4. */
function BronzeCarousel({ items }: { items: React.ReactNode[] }) {
  return (
    <CarouselRoot className="w-full">
      <CarouselTrack className="-ml-3">
        {items.map((node, i) => (
          <CarouselSlide key={i} slideClassName={s.bronzeSlide}>
            {node}
          </CarouselSlide>
        ))}
      </CarouselTrack>
      {items.length > 4 && (
        <CarouselDotsStrip
          slideCount={items.length}
          maxDots={6}
          loop={false}
          perView={{ base: 2, sm: 3, lg: 4 }}
          className="flex justify-center mt-4 space-x-2"
          activeClassName="bg-dld-gold2 scale-125"
          inactiveClassName="bg-gray-300 hover:bg-gray-400 dark:bg-white/30 dark:hover:bg-white/50 w-2 h-2"
        />
      )}
    </CarouselRoot>
  );
}

// ─── Promo ("pitch") placeholders ───────────────────────────────────────────

const PLATE_HEIGHT: Record<ChipSize, string> = { sm: "h-7", md: "h-10", lg: "h-14" };

function YourBrandPlate({ size }: { size: ChipSize }) {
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
      <div className={s.goldInner}>
        <YourBrandPlate size="lg" />
        <p className={s.goldName}>{p.pitchLabel}</p>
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
      <p className={s.silverName}>{p.pitchLabel}</p>
      <PromoCta label={p.cta} />
    </div>
  );
}

function BronzePlaceholder() {
  return (
    <div className="flex h-full flex-col items-start rounded-xl border border-gray-200 bg-white/60 p-3 dark:border-white/10 dark:bg-white/[0.02] snap-start">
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
      {tier === "bronze" && <BronzeCarousel items={sponsors.map((s) => <BronzeCard key={s.id} sponsor={s} />)} />}
    </div>
  );
}

/**
 * One placeholder element per tier, repeated in each open slot (keyed fragments): the RSC encoder
 * sends a repeated element once and refers to it after, and the promo variant is in every page's
 * payload (hidden unless `?promo=1`).
 */
const PLACEHOLDER: Record<SponsorTier, React.ReactElement> = {
  gold: <GoldPlaceholder />,
  silver: <SilverPlaceholder />,
  bronze: <BronzePlaceholder />,
};

function PromoTierBlock({ tier }: { tier: SponsorTier }) {
  const slots = Array.from({ length: SPONSOR_TIER_PROMO[tier].slots }, (_, i) => <Fragment key={i}>{PLACEHOLDER[tier]}</Fragment>);
  return (
    <div>
      <TierLabel tier={tier} />
      {tier === "gold" && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{slots}</div>}
      {tier === "silver" && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{slots}</div>}
      {tier === "bronze" && <BronzeCarousel items={slots} />}
    </div>
  );
}
