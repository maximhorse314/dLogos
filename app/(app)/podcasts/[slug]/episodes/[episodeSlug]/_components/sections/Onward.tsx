import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { ArrowLeftIcon, ArrowRightIcon } from "@radix-ui/react-icons";
import { ChevronRight, Heart, Plus, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { formatMs } from "@/lib/episodes/time";
import { cn } from "@/utils/utils";
import { GoldRingAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { EpisodePageModel } from "../../_lib/pageModel";
import { liveData } from "../../_lib/liveModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { GLASS } from "../sectionHeader";
import { action } from "../primitives/delegated";
import { renderableImage } from "@/lib/images/renderable";

/**
 * Where the fan goes next: "Keep the conversation going" (the show's top
 * nominees, `EpisodeFollowUpsSection`) and "More from <show>"
 * (`MoreEpisodesCarousel`).
 *
 * The original's Nominate buttons open the engage modal (quick vote; suggest a
 * guest); here they are links into the nominate flow (`/nominate`, the
 * quick entry on the pair, on the step the flow opens / the nominate entry on
 * the show), returning here —
 * the flow owns sign-in and the vote capture. The carousel is a scroll-snap
 * track with the delegated arrows; each tile's heart streams per viewer and
 * sits BESIDE the tile's link (a soft link would navigate before the delegated
 * host could cancel the click).
 */

const GLASS_HOVER =
  "hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300";

/** The dwarkesh `V3SectionHeader` the original uses: title + subtitle, the chevron collapses (checked = closed). */
function CollapsibleHeader({ id, title, subtitle, children }: { id: string; title: string; subtitle: string; children: React.ReactNode }) {
  const toggle = `collapse-${id}`;
  return (
    <div>
      <input id={toggle} type="checkbox" className="peer sr-only" aria-label={`Collapse ${title}`} />
      <div className="mb-5 sm:mb-8 peer-checked:[&_svg[data-chevron]]:rotate-0">
        <label htmlFor={toggle} className="flex cursor-pointer items-start gap-2.5 sm:gap-3 group text-left min-w-0">
          <ChevronRight
            data-chevron
            className="w-5 h-5 text-gray-500 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 mt-1.5 sm:mt-2 rotate-90"
          />
          <div className="min-w-0">
            <h2 className="font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-colors leading-tight">
              {title}
            </h2>
            <p className="text-sm text-gray-500 mt-1.5 leading-relaxed">{subtitle}</p>
          </div>
        </label>
      </div>
      <div className="peer-checked:hidden">{children}</div>
    </div>
  );
}

export async function FollowUpsSection({ model }: SectionProps) {
  // Each guest's pledge offer, read in the follow-ups' own statement: Nominate links the step the flow opens.
  const [followUps, offers] = await Promise.all([model.data.followUps(), model.data.followUpOffers()]);
  if (followUps.length === 0) return null;
  return (
    <CollapsibleHeader
      id="follow-ups"
      title="Keep the conversation going"
      subtitle="The conversations this episode set up. Nominate a guest to kick off the next campaign."
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {followUps.map((fu) => (
          <div key={fu.profileSlug} className={`${GLASS} ${GLASS_HOVER} flex flex-col p-4`}>
            <SiteLink href={`/podcasts/${model.podcast.slug}/guests/${fu.profileSlug}`} className="flex items-center gap-3 no-underline">
              <GoldRingAvatar name={fu.name} imageUrl={fu.imageUrl} size="lg" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-gray-900 dark:text-white">{fu.name}</div>
                {fu.xHandle && <div className="truncate text-[11px] text-gray-500">@{fu.xHandle.replace(/^@/, "")}</div>}
              </div>
            </SiteLink>
            {fu.pitch && <p className="mt-3 flex-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">{fu.pitch}</p>}
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
                <Users className="h-3 w-3" />
                {fu.votes.toLocaleString()} want this
              </span>
              <SiteLink
                href={model.nominateHref(fu.profileSlug, offers[fu.profileSlug] ?? false)}
                className={cn(buttonVariants({ variant: "primary", size: "sm" }), "!h-8 !px-3 !text-xs")}
              >
                <Plus className="h-3 w-3" />
                Nominate
              </SiteLink>
            </div>
          </div>
        ))}
        <SiteLink
          href={model.nominateHref()}
          className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-300 bg-transparent p-4 text-center text-gray-500 transition-colors hover:border-dld-gold2 hover:text-dld-goldInk dark:border-white/15"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-current">
            <Plus className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold">Suggest someone else</span>
        </SiteLink>
      </div>
    </CollapsibleHeader>
  );
}

const ARROW =
  "absolute top-1/2 z-10 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm transition-opacity disabled:opacity-30 sm:flex dark:border-white/10 dark:bg-[#0e0b16]";

export async function MoreEpisodesSection({ model }: SectionProps) {
  const episodes = await model.data.moreEpisodes();
  if (episodes.length === 0) return null;
  const podcastImage = model.podcast.image_url;

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">More from {model.podcast.name}</h2>
        <SiteLink href={`/podcasts/${model.podcast.slug}#episodes`} className="text-xs font-medium text-dld-violet hover:underline">
          View all →
        </SiteLink>
      </div>
      <div data-carousel className="relative w-full" role="region" aria-roledescription="carousel">
        <div data-carousel-track data-carousel-viewport className="overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar overscroll-x-contain">
          <div className="flex -ml-3">
            {episodes.map((ep) => {
              // The episode's own artwork, else the show's; the show's initials tile when neither renders.
              const art = renderableImage(ep.image_url, "show") ?? podcastImage;
              return (
                <div key={ep.id} role="group" aria-roledescription="slide" className="min-w-0 shrink-0 grow-0 basis-1/3 pl-3">
                  <div className="group relative h-full snap-start overflow-hidden rounded-xl border border-gray-200 bg-white transition-colors hover:border-dld-violet/40 dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
                    <SiteLink href={`/podcasts/${model.podcast.slug}/episodes/${ep.slug}`} className="block">
                      <ShowArtwork name={model.podcast.name} src={art} width={240} sizes="(min-width: 1024px) 240px, 45vw" className="rounded-none" />
                      <div className="p-3">
                        <p className="min-h-8 text-xs font-semibold text-gray-900 dark:text-white line-clamp-2 group-hover:text-dld-violet transition-colors">
                          {ep.title}
                        </p>
                        {typeof ep.duration_seconds === "number" && (
                          <p className="mt-1 text-[11px] text-gray-500">{formatMs(ep.duration_seconds * 1000)}</p>
                        )}
                      </div>
                    </SiteLink>
                    <div className="absolute top-2 right-2 z-10">
                      <ViewerSlot id={`heart:${ep.id}`}>
                        <CardHeart episodeId={ep.id} saved={false} />
                      </ViewerSlot>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {/* Arrows inside the carousel — the default outside placement bleeds into the sticky rail. */}
        <button type="button" data-carousel-step="-1" disabled aria-label="Previous slide" className={`${ARROW} left-2`}>
          <ArrowLeftIcon className="h-4 w-4" />
        </button>
        <button type="button" data-carousel-step="1" disabled={episodes.length <= 3} aria-label="Next slide" className={`${ARROW} right-2`}>
          <ArrowRightIcon className="h-4 w-4" />
        </button>
      </div>
    </>
  );
}

/** The viewer's filled heart on a card they favorited (a viewer hole); null keeps the
 *  empty one. The viewer's statement answers every card of the show's latest episodes at once. */
export async function ViewerCardHeart({ model, episodeId }: { model: EpisodePageModel; episodeId: string }) {
  const saved = await liveData(model).favorites();
  return saved.includes(episodeId) ? <CardHeart episodeId={episodeId} saved /> : null;
}

/** `EpisodeSaveButton` (icon variant, `kind="favorite"`, `surface: "episode_card"`). */
function CardHeart({ episodeId, saved }: { episodeId: string; saved: boolean }) {
  return (
    <button
      type="button"
      {...action("episode-save", { episodeId, kind: "favorite", saved: String(saved), surface: "episode_card" })}
      aria-label={saved ? "Favorited" : "Favorite"}
      aria-pressed={saved}
      className={`flex h-8 w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm transition-colors hover:bg-black/60 data-[pending=true]:opacity-50 ${
        saved ? "text-rose-400" : "text-white/80 hover:text-white"
      }`}
    >
      <Heart className="h-4 w-4" fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
