import { Fragment, Suspense } from "react";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { connection } from "next/server";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { ChevronUp, Podcast } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { inferPlatformFromUrl } from "@/lib/share/socialPlatform";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";
import { cn, formatNumber, initialsFromName } from "@/utils/utils";
import { pickTopThree } from "@/lib/play/podium";
import { TopThreePodium, TopThreePodiumSkeleton } from "@/app/_shared/sections/play/TopThreePodium";
import { SaylorCard, SaylorCardSkeleton } from "@/app/_shared/sections/saylor/SaylorCard";
import { loadSaylorSpotlightOnShow } from "@/app/_shared/sections/saylor/load";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { SocialIcon } from "@/app/_shared/primitives/SocialIcon";
import { resolveAvatarSrc, wellFormed } from "@/app/_shared/primitives/avatars";
import type { SectionProps } from "../../_lib/sectionTypes";
import { liveData } from "../../_lib/liveModel";
import type { HostedPodcast } from "@/services/podcasts";
import { DonateToCampaign } from "../islands/DonateToCampaign";
import { SpeakerStarButton } from "./SpeakerStar";
import { LinesBone } from "../skeletonBones";

/**
 * The speaker hero — server copy of `KOLProfileView`'s `SpeakerHeroV3` (same
 * markup and classes), entity tier: the gold ring avatar, social links, name,
 * the "Hosts" line, taxonomy, bio and the Vote CTA render from the entity
 * statement alone (the gate and the hosted shows), so the hero paints with the
 * gate; the top-three podium and the pledge line read the board, each in its
 * own boundary (cached: in the saved page). The favourite star is a viewer hole,
 * the stats line under the bio and the Saylor card live holes. The live band
 * and the Spin that stood under the hero are layout sections (`PlaySections`).
 *
 * Not ported (Admin Hub, finalization F3): the inline name editor. The bio's
 * More / Less is a CSS checkbox (the original's toggle shows past 220 characters).
 */

type SpeakerSocialChannel = { platform: string; label: string; href: string };

// Personal-brand social channels for specific speakers, keyed by canonical
// x_handle (lowercase, no "@"). Personal accounts only — not their podcast or
// company channels. Capped at 6 to fit the profile social row. (KOLProfileView's.)
const HARDCODED_SPEAKER_SOCIALS: Record<string, SpeakerSocialChannel[]> = {
  joerogan: [
    { platform: "x", label: "X", href: "https://x.com/joerogan" },
    { platform: "instagram", label: "Instagram", href: "https://instagram.com/joerogan" },
    { platform: "youtube", label: "YouTube", href: "https://www.youtube.com/@joerogan" },
    { platform: "facebook", label: "Facebook", href: "https://facebook.com/JOEROGAN" },
    { platform: "website", label: "Website", href: "https://joerogan.com" },
  ],
  saylor: [
    { platform: "x", label: "X", href: "https://x.com/saylor" },
    { platform: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/mjsaylor/" },
    { platform: "youtube", label: "YouTube", href: "https://www.youtube.com/channel/UCeMr7Ji0skwzjp5D21BOO6Q" },
    { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/michael_saylor" },
    { platform: "facebook", label: "Facebook", href: "https://www.facebook.com/Saylor" },
    { platform: "website", label: "Website", href: "https://www.michael.com" },
  ],
};

/** The hardcoded campaign-donation experiment (Anedot can't be iframed, so it opens in a new tab). */
const LILY_HANDLE = "lily4liberty";
const LILY_DONATE_URL = "https://secure.anedot.com/d1c9ea5a-433a-4d4f-a932-0750f65e247b/d1a7f952-d522-46af-9d1b-2abe8dfaf9a8";

const BIO_TOGGLE_CHARS = 220;

const SOCIAL_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-gray-500 transition-colors hover:text-gray-900 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400 dark:hover:bg-dld-white/10 dark:hover:text-white";

export function socialLinksFor(model: SectionProps["model"]): SpeakerSocialChannel[] {
  const { profile } = model;
  // Seeded/admin-managed socials (profiles.social_links) take priority over the
  // hardcoded per-handle map and the auto-derived x/website fallback.
  const seeded = (profile.social_links ?? [])
    .filter((s) => s?.url?.trim())
    .map((s) => ({ platform: inferPlatformFromUrl(s.url), label: s.name || "Link", href: s.url }));
  if (seeded.length) return seeded;
  const handle = (model.xHandle ?? "").toLowerCase();
  return (
    HARDCODED_SPEAKER_SOCIALS[handle] ?? [
      ...(model.xHandle ? [{ platform: "x", label: "X", href: `https://x.com/${model.xHandle}` }] : []),
      ...(profile.website ? [{ platform: "website", label: "Website", href: profile.website }] : []),
    ]
  );
}

export async function SpeakerHero({ model }: SectionProps) {
  const { profile } = model;
  // The gate's own statement (the model was built from it): the hero waits for nothing else.
  const [shows, nominated] = await Promise.all([model.data.hostedPodcasts(), model.data.nominated()]);
  const name = model.displayName;
  const avatar = resolveAvatarSrc(profile.image_url);
  const socials = socialLinksFor(model);
  const handle = (model.xHandle ?? "").toLowerCase();
  const bio = profile.bio;

  return (
    <div className="relative overflow-hidden py-6 sm:py-12">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-dld-violet/5 via-transparent to-transparent" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:gap-8">
          <div className="flex shrink-0 flex-col items-center gap-3 md:items-start">
            <div className="relative">
              <div className="absolute -inset-3 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 opacity-25 blur-2xl" />
              {/* The `Avatar` atom's speaker ring. Initials sit under the image, so a broken image shows them. */}
              <div className="relative inline-block rounded-full size-36 sm:size-44 shadow-2xl shadow-dld-gold2/10">
                <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                  <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
                    <div className="relative w-full h-full rounded-full overflow-hidden">
                      <div className="person-initials w-full h-full flex items-center justify-center rounded-full font-bold text-lg">
                        {wellFormed(initialsFromName(name))}
                      </div>
                      {avatar && (
                        <AvatarPhoto src={avatar} alt={name} width={176} height={176} priority className="absolute inset-0 h-full w-full object-cover rounded-full" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex w-full max-w-[176px] flex-wrap items-center justify-center gap-1.5">
              {socials.slice(0, 6).map((social) => (
                <a key={social.platform} href={social.href} target="_blank" rel="noopener noreferrer" className={SOCIAL_BUTTON} title={social.label}>
                  <SocialIcon platform={social.platform} />
                </a>
              ))}
              <ViewerSlot id="hero-star">
                <SpeakerStarButton model={model} favorited={false} variant="hero" />
              </ViewerSlot>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="group relative inline-block">
              <h1 className="font-author text-4xl font-bold leading-tight text-gray-900 dark:text-white sm:text-5xl">{wellFormed(name)}</h1>
            </div>
            <HostsLine shows={shows} />

            {/* The speaker's taxonomy — profiles.categories + profiles.tags, one row (TaxonomyChips). */}
            <TaxonomyChips categories={profile.categories ?? []} tags={profile.tags ?? []} max={6} className="mt-4 gap-1.5" />

            <div className="mt-4 max-w-2xl">
              {bio && bio.length > BIO_TOGGLE_CHARS && <input id="speaker-bio-more" type="checkbox" className="peer sr-only" aria-label="Show the full bio" />}
              <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300 line-clamp-3 peer-checked:line-clamp-none">
                {bio || "Fans are building the signal for where this speaker should appear next."}
              </p>
              {bio && bio.length > BIO_TOGGLE_CHARS && (
                <>
                  <label htmlFor="speaker-bio-more" className="mt-1 flex cursor-pointer items-center gap-1 text-xs text-gray-500 transition-colors hover:text-gray-800 dark:hover:text-gray-300 peer-checked:hidden">
                    More
                  </label>
                  <label htmlFor="speaker-bio-more" className="mt-1 hidden cursor-pointer items-center gap-1 text-xs text-gray-500 transition-colors hover:text-gray-800 dark:hover:text-gray-300 peer-checked:flex">
                    Less
                  </label>
                </>
              )}
              {/* The speaker's numbers, one line under the bio (2026-09-28). Hidden when every one is zero:
                  never there for a person nobody has nominated (the entity statement says so). */}
              {nominated && (
                <Suspense fallback={<HeroStatsLineSkeleton />}>
                  <HeroStatsLine model={model} />
                </Suspense>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col gap-3">
            {/* The board's top three: its own read, so the hero never waits for it; none for a person
                nobody has nominated (the entity statement says so), so no box to give back. */}
            {nominated && (
              <Suspense fallback={<HeroPodiumSkeleton />}>
                <HeroPodium model={model} />
              </Suspense>
            )}
            {/* The original's vote modal (speaker pre-filled, pick the show) is the nominate flow's entry. */}
            <SiteLink href={model.voteHref} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "md:!h-9 md:!text-base")}>
              <ChevronUp className="h-4 w-4" />
              Vote for {profile.first_name || "Speaker"}
            </SiteLink>
            {handle === LILY_HANDLE && <DonateToCampaign href={LILY_DONATE_URL} xHandle={handle} />}
          </div>
        </div>

        {model.pledgingUi && (
          <Suspense fallback={<PledgeLineSkeleton />}>
            <PledgeLine model={model} />
          </Suspense>
        )}

        {handle === "saylor" && (
          <div className="mt-8">
            <Suspense fallback={<SaylorCardSkeleton />}>
              <HeroSaylorCard model={model} />
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
}

/** The viewer's filled hero star (a viewer hole); null keeps the empty one. */
export async function ViewerHeroStar({ model }: SectionProps) {
  return (await liveData(model).favorited()) ? <SpeakerStarButton model={model} favorited variant="hero" /> : null;
}

function HostsLine({ shows }: { shows: HostedPodcast[] }) {
  if (shows.length === 0) return null;
  return (
    <p className="mt-2 flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
      <Podcast className="h-3.5 w-3.5 text-dld-violet" />
      <span>
        Hosts{" "}
        {shows.map((show, i) => (
          <Fragment key={show.id}>
            {i > 0 && (i === shows.length - 1 ? " & " : ", ")}
            <SiteLink href={`/podcasts/${show.slug}`} className="font-medium text-dld-violet underline-offset-2 hover:underline">
              {show.name}
            </SiteLink>
          </Fragment>
        ))}
      </span>
    </p>
  );
}

/** The three shows fans most want this person on, for the podium, from the board's loaded rows. */
async function HeroPodium({ model }: SectionProps) {
  // The ranking alone: the podium lands with the board statement, not with the money.
  const { nominations } = await model.data.ranking(model.boardCount);
  const top = pickTopThree(
    nominations.filter((n) => n.podcast?.name),
    (n) => n.votes_count ?? 0,
  );
  return (
    <TopThreePodium
      kind="show"
      items={top.map((n) => ({ key: n.podcast_id, name: n.podcast?.name ?? "", imageUrl: n.podcast?.image_url ?? null, votes: n.votes_count ?? 0 }))}
      openLabel="See every show"
      href="#nominations"
    />
  );
}

/** The hero's podium (the board's top three shows), hidden where the fit says the speaker has none: the
 *  hero skeleton's piece and the podium's own boundary's fallback. */
export function HeroPodiumSkeleton() {
  return (
    <div style={{ display: "var(--sk-d-podium,block)" }} aria-hidden="true">
      <TopThreePodiumSkeleton kind="show" />
    </div>
  );
}

/** The hero's pledge line, shown where the fit says there is one (its lines on a phone). */
export function PledgeLineSkeleton() {
  return (
    <div className="mt-3 text-[13px] font-medium" style={{ display: "var(--sk-pl,none)" }} aria-hidden="true">
      <LinesBone v="--sk-plm" bar="w-2/3" className="md:[--sk-plm:1]" />
    </div>
  );
}

// ─── Stats ───────────────────────────────────────────────────────────────────

/** One figure on the stats line. A zero is left out, as on the podcast page: it reads as broken, not as a fact. */
function StatLine({ value, one, many, hint }: { value: number; one: string; many: string; hint?: string }) {
  if (!value) return null;
  return (
    <span className="text-[14px] text-gray-500 dark:text-gray-400" title={hint}>
      <span className="font-author text-[20px] font-semibold tabular-nums text-gray-900 dark:text-white">{formatNumber(value)}</span> {value === 1 ? one : many}
    </span>
  );
}

/** The stats line's two leading figures in the line's own type, so it has the line's height
 *  (also the region skeleton's, `_components/skeletons.tsx`). */
export function HeroStatsLineSkeleton() {
  return (
    <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1" aria-hidden="true">
      {[
        ["12", "shows nominated on"],
        ["1.2K", "votes"],
      ].map(([n, label]) => (
        <span key={label} className="text-[14px]">
          <span className="font-author text-[20px] font-semibold">
            <TextBone text={n} />
          </span>{" "}
          <TextBone text={label} />
        </span>
      ))}
    </div>
  );
}

async function HeroStatsLine({ model }: SectionProps) {
  const stats = await liveData(model).stats();
  return (
    <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 empty:hidden" data-hero-stats>
      <StatLine value={stats.active_nominations} one="show nominated on" many="shows nominated on" hint="Podcasts where fans want this speaker booked" />
      <StatLine value={stats.total_signatures} one="vote" many="votes" hint="Community votes across all podcast nominations" />
      <StatLine value={stats.fan_count} one="fan" many="fans" hint="Unique fans backing this speaker" />
    </div>
  );
}

/**
 * What fans have pledged behind this speaker (P6a U4), across every show — the
 * board read's speaker-level aggregate, not a sum of its page. Absent when
 * there is none.
 */
async function PledgeLine({ model }: SectionProps) {
  const pledge_summary = await model.data.pledgeSummary();
  if (!pledge_summary || pledge_summary.total_amount_cents <= 0) return null;
  return (
    <p className="mt-3 text-[13px] font-medium text-dld-goldInk dark:text-dld-gold2">
      {PLEDGE_DISCOVERY_COPY.speakerAggregate(formatCents(pledge_summary.total_amount_cents), model.displayName, pledge_summary.nomination_count)}
    </p>
  );
}

async function HeroSaylorCard({ model }: SectionProps) {
  await connection(); // live: a hole in the saved page, never a fetch the prerender aborts
  const { id, first_name, last_name, image_url, slug } = model.profile;
  const card = await loadSaylorSpotlightOnShow({ id, first_name, last_name, image_url, slug }, "profile", model.routeSlug);
  return card ? <SaylorCard spotlight={card.spotlight} podcast={card.podcast} /> : null;
}
