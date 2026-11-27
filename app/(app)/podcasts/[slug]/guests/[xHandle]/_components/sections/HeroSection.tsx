import { Suspense } from "react";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import Image from "next/image";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { ArrowLeftIcon, ArrowRightIcon } from "@radix-ui/react-icons";
import { ChevronUp, HelpCircle, Lightbulb, Share2 } from "lucide-react";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { buildSlideShareUrl, selectCarouselTemplates } from "@/lib/share-templates/heroCarousel";
import { cn, formatNumber, initialsFromName } from "@/utils/utils";
import { NomineeAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { action, share, type ShareSpec } from "../primitives/delegated";
import type { LiveRequest, EntitySectionProps } from "../../_lib/sectionTypes";
import type { NominationViewer } from "../../_lib/types";
import type { NominationEntityModel } from "../../_lib/pageModel";
import { ChampionedByRow, ChampionedByRowSkeleton } from "./ChampionedByRow";
import { imageUrlOr, unwrapProxiedImage } from "@/lib/images/renderable";

/**
 * Server copy of `components/nomination/HeroSection.tsx` (+ HeroShareCarousel,
 * HostsAvatarStack) as the Pages route mounts it. Renders from `core` alone;
 * the two pieces that need another read — the "to discuss" chip (sections)
 * and the carousel's `?ref=` (viewer) — stream in behind their own Suspense.
 *
 * Dropped from the original: the admin title pencil and the admin "add host"
 * slot (inline admin editing lives in the admin hub).
 */

const PURPLE = "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)";

export function HeroSection({ model, live }: EntitySectionProps & { live: LiveRequest }) {
  const { core } = model;
  const podcast = core.podcast;
  const defaultTitle = `Get ${model.nomineeName} on ${podcast.name || ""}`;
  const displayTitle = core.metadataRow?.custom_title || defaultTitle;

  const { slides, handle: shareHandle } = heroShare(model);

  return (
    <section className="hero-section">
      <div className="space-y-6">
        <div className="group relative">
          <h1 className="font-author text-4xl sm:text-5xl lg:text-[56px] font-medium tracking-[-0.03em] text-gray-900 dark:text-white leading-[1.06]">
            {displayTitle}
          </h1>
        </div>

        <TaxonomyChips chips={model.taxonomy} max={4} />

        {model.visible("topics_carousel") && (
          <Suspense fallback={<ToDiscussChipSkeleton />}>
            <ToDiscussChip model={model} />
          </Suspense>
        )}
      </div>

      {slides.length > 0 ? (
        // The carousel's share links carry the voter's `?ref=` (a viewer hole); it looks the same, so it
        // stays on screen while the hole streams.
        <ViewerSlot id="hero-share" pending="default">
          <HeroShareCarousel model={model} slides={slides} handle={shareHandle} refCode={null} />
        </ViewerSlot>
      ) : (
        <div className="flex items-center justify-between max-w-lg mx-auto pt-14 pb-6 overflow-visible">
          <div className="group flex-shrink-0">
            <div className="relative w-32 h-32 md:w-40 md:h-40 transition-all">
              <div className="absolute -inset-3 rounded-full opacity-50 blur-xl bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              <div className="absolute -inset-2 rounded-full opacity-40 blur-lg bg-gradient-to-r from-dld-gold3 via-dld-gold2 to-dld-gold1" style={{ animationDelay: "150ms" }} />
              <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[3px]">
                <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[4px] overflow-hidden">
                  <NomineeAvatar
                    src={core.nominee?.image_url}
                    name={model.nomineeName}
                    initialsClassName="text-3xl md:text-4xl"
                    priority
                    sizes="(min-width: 768px) 160px, 128px"
                  />
                </div>
              </div>
            </div>
          </div>

          <BlinkerArrow size="lg" duration={5000} />

          <div className="relative w-32 h-32 md:w-40 md:h-40 flex-shrink-0 overflow-visible">
            <div className="group block w-full h-full relative overflow-visible">
              <div className="relative w-full h-full transition-all overflow-visible">
                <div className="absolute -inset-3 rounded-2xl opacity-50 blur-xl pointer-events-none" style={{ background: PURPLE }} />
                <div className="absolute -inset-2 rounded-2xl opacity-40 blur-lg pointer-events-none" style={{ background: PURPLE, animationDelay: "150ms" }} />
                <div className="absolute inset-0 rounded-2xl p-[3px]" style={{ background: PURPLE }}>
                  <div className="w-full h-full rounded-xl bg-white dark:bg-[#0e0b16] p-[4px]">
                    <ShowArtwork name={podcast.name} src={podcast.image_url} alt={podcast.name || ""} width={160} priority className="h-full rounded-lg" />
                  </div>
                </div>
              </div>
            </div>

            {model.visible("hero_speaker_overlay") && <HostsAvatarStack model={model} />}
          </div>
        </div>
      )}

      <Suspense fallback={<ChampionedByRowSkeleton />}>
        <ChampionedByRow model={model} />
      </Suspense>
    </section>
  );
}

// ─── "To discuss" chip ──────────────────────────────────────────────────────

/** The chip's streaming fallback: its real label and a bone of the chip's box
 *  (`py-2.5` + a 20px line + the 1px border = 42px), so it doesn't pop in. */
function ToDiscussChipSkeleton() {
  return (
    <div className="flex flex-col gap-1.5 pt-0.5" aria-hidden>
      <span className="text-[11px] font-semibold tracking-[0.18em] uppercase text-dld-goldInk pl-0.5">to discuss</span>
      <Bone className="h-[42px] w-80 max-w-full rounded-xl" />
    </div>
  );
}

/**
 * The original rotates through every topic/question every 2.6s. Here the
 * top-voted one is shown statically (the list is sorted exactly as the
 * original sorts it, so this is the original's first frame).
 */
async function ToDiscussChip({ model }: { model: NominationEntityModel }) {
  const sections = await model.data.sections();
  const items = [
    ...(sections.topics ?? []).map((t: any) => ({
      id: t.id as string,
      topic: t.title as string,
      votes: (t.votes_count as number) || 0,
      type: "statement" as const,
      has_voted: Boolean(t.has_voted),
    })),
    ...(sections.questions ?? []).map((q: any) => ({
      id: q.id as string,
      topic: q.title as string,
      votes: (q.votes_count as number) || 0,
      type: "question" as const,
      has_voted: Boolean(q.has_voted),
    })),
  ].sort((a, b) => b.votes - a.votes);

  const current = items[0];
  if (!current) return null;

  return (
    <div className="flex flex-col gap-1.5 pt-0.5">
      <span className="text-[11px] font-semibold tracking-[0.18em] uppercase text-dld-goldInk pl-0.5">to discuss</span>
      <div className="inline-flex items-stretch self-start max-w-xl min-w-0 rounded-xl overflow-hidden border border-gray-200/80 dark:border-dld-white/[0.08] text-sm">
        <button
          type="button"
          {...action("topic-upvote", { topicId: current.id, voted: String(current.has_voted) })}
          className={`flex items-center gap-1 px-3 flex-shrink-0 border-r transition-colors data-[pending=true]:opacity-50 ${
            current.has_voted
              ? "border-dld-violet/30 bg-dld-violet/[0.10] text-dld-violet"
              : "border-gray-200/80 dark:border-dld-white/[0.08] bg-white/70 dark:bg-dld-white/[0.04] text-gray-500 dark:text-gray-400 hover:bg-gray-100/60 dark:hover:bg-dld-white/[0.07] hover:text-dld-violet dark:hover:text-dld-violet"
          }`}
        >
          <ChevronUp className="w-3.5 h-3.5" />
          <span className="font-semibold text-xs tabular-nums">{formatNumber(current.votes)}</span>
        </button>

        <a
          href="#shape"
          className="flex items-center gap-2 px-3 py-2.5 min-w-0 bg-white/70 dark:bg-dld-white/[0.04] text-gray-800 dark:text-gray-100 hover:bg-violet-50/50 dark:hover:bg-dld-violet/5 transition-colors cursor-pointer"
        >
          <span className="flex-shrink-0 text-amber-500">
            {current.type === "question" ? <HelpCircle className="w-3.5 h-3.5" /> : <Lightbulb className="w-3.5 h-3.5" />}
          </span>
          <span className="font-medium truncate">{current.topic}</span>
        </a>
      </div>
    </div>
  );
}

// ─── Host overlay (HostsAvatarStack) ────────────────────────────────────────

const SLOT_BASE = "absolute -bottom-2 -right-2 pointer-events-auto flex items-center";

type HostEntry = { href: string; name: string; image_url: string | null };

/** The show's first two linked hosts (`host_profiles`: podcast_hosts → profiles, by
 *  position), each linking to their speaker page. */
function hostEntries(model: NominationEntityModel): HostEntry[] {
  const rows = (model.core.hostProfiles ?? []) as Array<{
    first_name?: string | null;
    last_name?: string | null;
    slug?: string | null;
    image_url?: string | null;
  } | null>;
  return rows.flatMap((row): HostEntry[] => {
    if (!row?.slug) return [];
    const name = [row.first_name, row.last_name].filter(Boolean).join(" ") || row.slug;
    return [{ href: `/profiles/${row.slug}`, name, image_url: row.image_url ?? null }];
  });
}

function GoldRing({ src, name, size = "md" }: { src: string | null; name: string; size?: "md" | "sm" }) {
  const sizeClass = size === "md" ? "w-12 h-12 md:w-14 md:h-14" : "w-10 h-10 md:w-12 md:h-12";
  const px = size === "md" ? 56 : 48;
  const proxiedSrc = src ? imageUrlOr(src, "") : "";
  return (
    <div className={`relative ${sizeClass}`}>
      <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-lg">
        {/* Initials underneath, photo on top; a photo that fails is hidden (ImageFallbacks). */}
        <div className="relative w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
          <div className="person-initials w-full h-full rounded-full flex items-center justify-center font-semibold text-sm">
            {initialsFromName(name)}
          </div>
          {proxiedSrc && (
            <AvatarPhoto
              src={proxiedSrc}
              alt=""
              width={px}
              height={px}
              loading="lazy"
              className="absolute inset-[2px] w-[calc(100%-4px)] h-[calc(100%-4px)] object-cover rounded-full"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function HostsAvatarStack({ model }: { model: NominationEntityModel }) {
  const filled = hostEntries(model);
  if (filled.length === 0) return null;

  if (filled.length === 1) {
    const h = filled[0];
    return (
      <div className={SLOT_BASE}>
        <SiteLink href={h.href} className="block hover:scale-105 transition-transform">
          <GoldRing src={h.image_url} name={h.name} />
        </SiteLink>
      </div>
    );
  }

  const [a, b] = filled;
  return (
    <div className={SLOT_BASE}>
      <SiteLink href={a.href} className="block hover:scale-105 transition-transform">
        <GoldRing src={a.image_url} name={a.name} size="sm" />
      </SiteLink>
      <SiteLink href={b.href} className="block hover:scale-105 transition-transform -ml-4">
        <GoldRing src={b.image_url} name={b.name} size="sm" />
      </SiteLink>
    </div>
  );
}

// ─── Share-template carousel (HeroShareCarousel) ────────────────────────────

type Slide = { slot: number; imageUrl: string };

/*
 * Embla is replaced by CSS. Below md the track is a native scroll-snap row
 * (swipe, like the original on phones, where its arrows/dots are hidden). From
 * md up, radio inputs drive a transform; the arrows and dots are labels for
 * them. Class strings are spelled out per slide index (hero_order holds at
 * most 9 slots) because Tailwind only sees literal class names.
 */
const SHIFT = [
  "",
  "md:group-has-[#hero-slide-r-1:checked]/hc:-translate-x-[100%]",
  "md:group-has-[#hero-slide-r-2:checked]/hc:-translate-x-[200%]",
  "md:group-has-[#hero-slide-r-3:checked]/hc:-translate-x-[300%]",
  "md:group-has-[#hero-slide-r-4:checked]/hc:-translate-x-[400%]",
  "md:group-has-[#hero-slide-r-5:checked]/hc:-translate-x-[500%]",
  "md:group-has-[#hero-slide-r-6:checked]/hc:-translate-x-[600%]",
  "md:group-has-[#hero-slide-r-7:checked]/hc:-translate-x-[700%]",
  "md:group-has-[#hero-slide-r-8:checked]/hc:-translate-x-[800%]",
];
const SHOW_WHEN = [
  "group-has-[#hero-slide-r-0:checked]/hc:flex",
  "group-has-[#hero-slide-r-1:checked]/hc:flex",
  "group-has-[#hero-slide-r-2:checked]/hc:flex",
  "group-has-[#hero-slide-r-3:checked]/hc:flex",
  "group-has-[#hero-slide-r-4:checked]/hc:flex",
  "group-has-[#hero-slide-r-5:checked]/hc:flex",
  "group-has-[#hero-slide-r-6:checked]/hc:flex",
  "group-has-[#hero-slide-r-7:checked]/hc:flex",
  "group-has-[#hero-slide-r-8:checked]/hc:flex",
];
/** Slide 0 is the default: its arrows and dot are styled by plain classes and
 *  switched OFF by another slide's radio, never ON by a `:has()` match (a
 *  streamed-in `:has()` rule can stay unapplied in Chromium until toggled). */
const HIDE_WHEN = [
  "group-has-[#hero-slide-r-0:checked]/hc:hidden",
  "group-has-[#hero-slide-r-1:checked]/hc:hidden",
  "group-has-[#hero-slide-r-2:checked]/hc:hidden",
  "group-has-[#hero-slide-r-3:checked]/hc:hidden",
  "group-has-[#hero-slide-r-4:checked]/hc:hidden",
  "group-has-[#hero-slide-r-5:checked]/hc:hidden",
  "group-has-[#hero-slide-r-6:checked]/hc:hidden",
  "group-has-[#hero-slide-r-7:checked]/hc:hidden",
  "group-has-[#hero-slide-r-8:checked]/hc:hidden",
];
const DOT0_INACTIVE =
  "group-has-[#hero-slide-r-1:checked]/hc:w-1.5 group-has-[#hero-slide-r-1:checked]/hc:bg-white/55 group-has-[#hero-slide-r-2:checked]/hc:w-1.5 group-has-[#hero-slide-r-2:checked]/hc:bg-white/55 group-has-[#hero-slide-r-3:checked]/hc:w-1.5 group-has-[#hero-slide-r-3:checked]/hc:bg-white/55 group-has-[#hero-slide-r-4:checked]/hc:w-1.5 group-has-[#hero-slide-r-4:checked]/hc:bg-white/55 group-has-[#hero-slide-r-5:checked]/hc:w-1.5 group-has-[#hero-slide-r-5:checked]/hc:bg-white/55 group-has-[#hero-slide-r-6:checked]/hc:w-1.5 group-has-[#hero-slide-r-6:checked]/hc:bg-white/55 group-has-[#hero-slide-r-7:checked]/hc:w-1.5 group-has-[#hero-slide-r-7:checked]/hc:bg-white/55 group-has-[#hero-slide-r-8:checked]/hc:w-1.5 group-has-[#hero-slide-r-8:checked]/hc:bg-white/55";
const radioId = (i: number) => `hero-slide-r-${i}`;

/** Active-dot styles per slide, spelled out so Tailwind generates them. */
const DOT_ACTIVE = [
  "group-has-[#hero-slide-r-0:checked]/hc:w-4 group-has-[#hero-slide-r-0:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-1:checked]/hc:w-4 group-has-[#hero-slide-r-1:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-2:checked]/hc:w-4 group-has-[#hero-slide-r-2:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-3:checked]/hc:w-4 group-has-[#hero-slide-r-3:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-4:checked]/hc:w-4 group-has-[#hero-slide-r-4:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-5:checked]/hc:w-4 group-has-[#hero-slide-r-5:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-6:checked]/hc:w-4 group-has-[#hero-slide-r-6:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-7:checked]/hc:w-4 group-has-[#hero-slide-r-7:checked]/hc:bg-white",
  "group-has-[#hero-slide-r-8:checked]/hc:w-4 group-has-[#hero-slide-r-8:checked]/hc:bg-white",
];

/** Inside the image, bottom right: small, dark, quiet until the card is hovered (GoFundMe). */
const ARROW =
  "pointer-events-auto w-8 h-8 items-center justify-center rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-sm opacity-75 group-hover/hc:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer";

/** The hero carousel's slides and the share handle, from the cached model. */
function heroShare(model: NominationEntityModel): { slides: Slide[]; handle: string } {
  const { core } = model;
  const slides = selectCarouselTemplates((core.shareTemplates ?? []) as { slot: number; hero_order: number | null; image_url: string }[]).map(
    (t) => ({ slot: t.slot, imageUrl: unwrapProxiedImage(t.image_url) }),
  );
  return { slides, handle: core.resolvedNominee.x_handle || core.nomineeCacheKey || core.nominee?.x_handle || "" };
}

/** The carousel with the voter's `?ref=` on its share links (a viewer hole); null when
 *  they have no invite code, so the cached carousel stays. */
export async function ViewerHeroShareCarousel({ model, state }: { model: NominationEntityModel; state: Promise<NominationViewer | null> }) {
  const { slides, handle } = heroShare(model);
  // The viewer read alone (a viewer hole awaits only its own tier, page.md §2), never the live counts.
  const refCode = (await state)?.signature?.invite_code ?? null;
  return slides.length > 0 && refCode ? <HeroShareCarousel model={model} slides={slides} handle={handle} refCode={refCode} /> : null;
}

function HeroShareCarousel({
  model,
  slides,
  handle,
  refCode,
}: {
  model: NominationEntityModel;
  slides: Slide[];
  handle: string;
  refCode: string | null;
}) {
  const podcastSlug = model.core.podcast.slug as string;
  const n = Math.min(slides.length, SHIFT.length);
  const shown = slides.slice(0, n);
  const single = n === 1;

  const specFor = (slot: number): ShareSpec => {
    const spec: ShareSpec & { extra: { slot: number } } = {
      url: buildSlideShareUrl(model.origin, podcastSlug, handle, slot, refCode),
      target: {
        kind: "guest",
        podcastId: "unknown",
        nomineeXHandle: handle.startsWith("@") ? handle : `@${handle}`,
        podcastSlug,
        inviteCode: refCode ?? undefined,
      },
      surface: "hero_share_carousel",
      extra: { slot },
    };
    return spec;
  };

  return (
    <div className="pt-6">
      <div className="relative w-full group/hc" role="region" aria-roledescription="carousel">
        {/* Radios FIRST: Chromium doesn't re-evaluate `:has()` for elements
            parsed before the input they depend on. */}
        {!single && (
          <div hidden>
            {shown.map((_, i) => (
              <input key={i} type="radio" name="hero-share-carousel" id={radioId(i)} defaultChecked={i === 0} />
            ))}
          </div>
        )}
        <div className="overflow-hidden max-md:overflow-x-auto max-md:snap-x max-md:snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className={cn("flex -ml-0 md:transition-transform md:duration-500 md:ease-out", ...SHIFT.slice(0, n))}>
            {shown.map((slide, index) => (
              <div
                key={slide.slot}
                role="group"
                aria-roledescription="slide"
                className="min-w-0 shrink-0 grow-0 pl-0 basis-full max-md:snap-center"
                style={{ flexBasis: "100%", maxWidth: "100%" }}
              >
                <button
                  type="button"
                  {...share("copy_link", specFor(slide.slot), "Link copied")}
                  aria-label="Share this template"
                  className="group relative block w-full rounded-2xl overflow-hidden ring-1 ring-[#342249]/[0.08] dark:ring-white/10 bg-gray-900 cursor-pointer"
                  style={{ aspectRatio: "1200 / 630" }}
                >
                  <Image
                    src={slide.imageUrl}
                    alt={`Share template ${slide.slot}`}
                    fill
                    sizes="(min-width: 672px) 672px, 100vw"
                    priority={index === 0}
                    loading={index === 0 ? undefined : "lazy"}
                    className="object-cover"
                    draggable={false}
                  />
                  <span className="absolute top-2 right-2 z-10 h-9 w-9 rounded-lg flex items-center justify-center bg-black/60 group-hover:bg-black/80 border border-white/20 backdrop-blur transition-colors">
                    <Share2 className="h-4 w-4 text-white" />
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Dots bottom left and arrows bottom right, both INSIDE the image (GoFundMe). The
            layer passes clicks through to the slide except on its own controls. */}
        {!single && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 hidden md:flex items-end justify-between px-4 pb-3.5">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-black/25 px-2 py-1.5 backdrop-blur-sm">
              {shown.map((_, i) => (
                <label
                  key={i}
                  htmlFor={radioId(i)}
                  className={cn(
                    "h-1.5 rounded-full cursor-pointer transition-all duration-300 hover:bg-white/80",
                    i === 0 ? ["w-4 bg-white", DOT0_INACTIVE] : ["w-1.5 bg-white/55", DOT_ACTIVE[i]],
                  )}
                  aria-label={`Go to slide group ${i + 1}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {shown.map((_, i) => (
                <label key={i} htmlFor={radioId((i - 1 + n) % n)} className={cn(ARROW, i === 0 ? ["flex", HIDE_WHEN.slice(1, n)] : ["hidden", SHOW_WHEN[i]])} aria-label="Previous">
                  <ArrowLeftIcon className="w-4 h-4 text-white" />
                </label>
              ))}
              {shown.map((_, i) => (
                <label key={i} htmlFor={radioId((i + 1) % n)} className={cn(ARROW, i === 0 ? ["flex", HIDE_WHEN.slice(1, n)] : ["hidden", SHOW_WHEN[i]])} aria-label="Next">
                  <ArrowRightIcon className="w-4 h-4 text-white" />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
