import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { Calendar, Clock, Heart, Share2, Sparkles, Star } from "lucide-react";
import { mapRssToV3Episodes } from "@/lib/podcast/v3Mappers";
import type { V3Episode } from "@/lib/podcast/v3Types";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { paramPatch } from "@/app/_shared/lib/urlState";
import { EPISODES_FIRST_READ, EPISODES_MAX_LIMIT, EPISODES_PAGE_SIZE } from "../../_lib/loaders/bundles";
import { sectionTarget } from "../../_lib/requestModel";
import { liveData } from "../../_lib/liveModel";
import { loadEpisodesBody } from "../../_lib/sectionActions";
import type { PodcastPageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { EpisodePlayButton } from "../islands/EpisodePlayButton";
import { action, dialog, swap, swapCurrent } from "../primitives/delegated";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { renderableImage } from "@/lib/images/renderable";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";

/**
 * "Latest Episodes" — the server copy of `V3LatestEpisodes`: six cards, then
 * "More" (six at a time, `?episodes_page=` applied on hydration, re-rendered from the
 * top through `SwapRegion`), featured-first (the admin's pick, then the processed episodes
 * the original auto-features with an "AI breakdown" badge). Each card links to
 * its episode page; its play controls are the one island (`EpisodePlayButton`),
 * its heart is a viewer hole (the unsaved heart until it streams) and toggles through the page's ActionHost
 * (`episode-save`), and share opens the page's share dialog. A show with no
 * episodes draws no section (the original draws its header over an empty grid).
 */

export const MAX_EPISODES_PAGE = Math.floor(EPISODES_MAX_LIMIT / EPISODES_PAGE_SIZE);
const EPISODES_URL_STATE = { section: "episodes", keys: ["page"] } as const;

export async function EpisodesSection({ model }: SectionProps) {
  const body = await EpisodesBody({ model, page: 1 });
  if (!body) return null;
  return (
    <SectionShell
      title={model.titleFor("episodes") ?? "Latest Episodes"}
      subtitle={model.subtitleFor("episodes") || undefined}
      stuckTitle="default"
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <SwapRegion action={loadEpisodesBody.bind(null, sectionTarget(model))} urlState={EPISODES_URL_STATE}>
        {body}
      </SwapRegion>
    </SectionShell>
  );
}

export async function EpisodesBody({ model, page }: { model: PodcastPageModel; page: number }) {
  const shownCount = page * EPISODES_PAGE_SIZE;
  const [{ episodes, hasMore: routeHasMore }, processed] = await Promise.all([
    model.data.episodes(Math.max(EPISODES_FIRST_READ, shownCount)),
    model.data.processedEpisodes(),
  ]);
  if (episodes.length === 0) return null;
  const manual = new Set(model.podcast.page_config?.featured_episode_guids ?? []);
  const auto = new Set(processed);
  const isFeatured = (ep: V3Episode) => manual.has(ep.id) || auto.has(ep.id);
  // Featured first, stable within each group — applied to what is shown only.
  const shown = mapRssToV3Episodes(episodes.slice(0, shownCount)).sort((a, b) => Number(isFeatured(b)) - Number(isFeatured(a)));
  const hasMore = (episodes.length > shownCount || routeHasMore) && page < MAX_EPISODES_PAGE;
  const podcastImage = model.podcast.image_url ?? undefined;
  const savedIds = shown.flatMap((ep) => (ep.dbId ? [ep.dbId] : [])).join(",");

  return (
    <div>
      <span hidden {...swapCurrent({ page })} />
      <style>{"@keyframes epShimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(400%); } }"}</style>
      <div className="relative group-data-[loading=more]/swap:opacity-60 transition-opacity">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {shown.map((ep) => (
            <EpisodeCard
              key={ep.id}
              model={model}
              ep={ep}
              podcastImage={podcastImage}
              manualFeatured={manual.has(ep.id)}
              autoFeatured={auto.has(ep.id)}
              savedIds={savedIds}
            />
          ))}
        </div>
        {hasMore && (
          <div className="absolute bottom-0 inset-x-0 h-14 bg-gradient-to-t from-white via-white/60 dark:from-[#0e0b16] dark:via-[#0e0b16]/60 to-transparent pointer-events-none" />
        )}
      </div>

      <ShowMoreLess
        className="mt-10 mb-8 relative z-10"
        less={page > 1 ? { attrs: swap({ page: 1 }, { kind: "more", href: paramPatch("episodes", { page: null }), scroll: true }) } : null}
        more={hasMore ? { attrs: swap({ page: page + 1 }, { kind: "more", href: paramPatch("episodes", { page: page + 1 }) }) } : null}
      />
    </div>
  );
}

function EpisodeCard({
  model,
  ep,
  podcastImage,
  manualFeatured,
  autoFeatured,
  savedIds,
}: {
  model: PodcastPageModel;
  ep: V3Episode;
  podcastImage?: string;
  manualFeatured: boolean;
  autoFeatured: boolean;
  savedIds: string;
}) {
  const href = ep.slug ? `/podcasts/${model.podcast.slug}/episodes/${ep.slug}` : null;
  const featured = manualFeatured || autoFeatured;
  // The episode's own artwork, else the show's; the show's initials tile when neither renders.
  const artwork = renderableImage(ep.artworkUrl, "show") ?? podcastImage;
  const shareContext = JSON.stringify({ type: "episode", title: ep.title, guestName: ep.guestName, date: ep.date, duration: ep.duration });

  return (
    <div
      className={`relative rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border shadow-sm dark:shadow-none overflow-hidden hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors group ${
        featured ? "border-amber-300 dark:border-amber-600/40 ring-1 ring-amber-200/50 dark:ring-amber-700/30" : "border-gray-200 dark:border-dld-white/10"
      } ${href ? "cursor-pointer" : ""}`}
    >
      {/* Whole-card click-through; the controls sit above it (z-10). A duplicate of the title link. */}
      {href && <SiteLink href={href} prefetch={false} className="absolute inset-0 z-[1]" tabIndex={-1} aria-hidden="true" />}
      <div className="relative aspect-square overflow-hidden">
        <ShowArtwork name={model.podcast.name} src={artwork} width={280} sizes="(min-width: 1024px) 280px, 45vw" className="rounded-none" />
        <div className="absolute inset-0 bg-black/30" />
        {manualFeatured ? (
          <div className="absolute top-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/90 text-white text-[10px] font-medium">
            <Star className="w-2.5 h-2.5 fill-white" />
            Featured
          </div>
        ) : autoFeatured ? (
          <div className="absolute top-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-dld-violet/90 text-white text-[10px] font-medium">
            <Sparkles className="w-2.5 h-2.5 fill-white" />
            AI breakdown
          </div>
        ) : null}
        {ep.dbId && (
          <div className="absolute top-2 right-2 z-10">
            <ViewerSlot id={`episode-heart:${ep.dbId}`} args={{ ids: savedIds }}>
              <SaveHeart episodeId={ep.dbId} saved={false} />
            </ViewerSlot>
          </div>
        )}
        <EpisodePlayButton id={ep.id} url={ep.listenUrl ?? null} />
      </div>

      <div className="p-4">
        {/* Two title lines and one guest line, always: every card is one height, so the grid's
            skeleton fits any show. */}
        <p className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2 min-h-10 mb-1">
          {href ? (
            <SiteLink href={href} prefetch={false} className="relative z-10 hover:text-dld-violet transition-colors">
              {ep.title}
            </SiteLink>
          ) : (
            ep.title
          )}
        </p>
        <p className="text-xs text-dld-violet mb-2 line-clamp-1">with {ep.guestName}</p>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          <span className="flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {ep.date}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {ep.duration}
          </span>
          <TaxonomyChips categories={ep.categories} tags={ep.tags} max={2} variant="text" />
        </div>
        <div className="flex items-center justify-between mt-2">
          <p className="text-xs text-gray-500 line-clamp-1 flex-1">{ep.description}</p>
          <button
            type="button"
            {...dialog("share", { context: shareContext })}
            className="relative z-10 text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1 flex-shrink-0 ml-2"
            title="Share"
          >
            <Share2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** The viewer's filled heart on a card they favorited; null keeps the empty one (a viewer hole).
 *  `ids` is the card list's, so one read answers every card. */
export async function ViewerSaveHeart({ model, episodeId, ids }: { model: PodcastPageModel; episodeId: string; ids: string }) {
  const saved = await liveData(model).episodeFavorites(ids);
  return saved.includes(episodeId) ? <SaveHeart episodeId={episodeId} saved /> : null;
}

/** `EpisodeSaveButton` (`kind="favorite"`, icon variant). */
function SaveHeart({ episodeId, saved }: { episodeId: string; saved: boolean }) {
  return (
    <button
      type="button"
      {...action("episode-save", { episodeId, saved: String(saved) })}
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
