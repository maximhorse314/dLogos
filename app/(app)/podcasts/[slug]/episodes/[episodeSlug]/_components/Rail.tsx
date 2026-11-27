import { Suspense } from "react";
import { Check, Link2 } from "lucide-react";
import { guestNameFromTitle } from "@/lib/podcast/v3Mappers";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { BlockSkeleton, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { EpisodePageModel } from "../_lib/pageModel";
import { liveData } from "../_lib/liveModel";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { share, type ShareSpec } from "./primitives/delegated";
import { GLASS } from "./sectionHeader";
import { RateEpisodeForm } from "./islands/RateEpisodeForm";
import { GuestAvatar } from "./islands/GuestAvatar";

/**
 * The rail — `EpisodeRightRail` / `EpisodeMobileRail` (`EpisodeRailCards`).
 * The Pages route renders the cards twice, a sticky desktop rail and an inline
 * mobile mirror, each hidden at the other size; here they render ONCE in an
 * `<aside>` that the page's grid places above the sections below `lg` (a 2-up
 * grid) and in the sticky right column from `lg`.
 *
 * The admin-only "Generate breakdown" card is not here (Admin Hub,
 * app-router-finalization.md F3). The share card is cached (content); the
 * rating form is a viewer slot: the visitor's form, streamed from the server.
 */
/** The rail's box: above the sections below `lg` (a 2-up grid from `sm`), the sticky right column from `lg`. */
export const RAIL = "order-first grid grid-cols-1 gap-4 self-start sm:grid-cols-2 lg:order-none lg:block lg:sticky lg:top-[calc(47px+4rem)] lg:space-y-6";

export function EpisodeRail({ model }: { model: EpisodePageModel }) {
  return (
    <aside className={RAIL} {...skeletonTarget("rail")}>
      <div className={`${GLASS} p-5`}>
        <ViewerSlot id="rate">
          <RateForm model={model} mine={null} />
        </ViewerSlot>
      </div>
      <Suspense fallback={<BlockSkeleton className={SHARE_CARD_HEIGHT} />}>
        <ShareEpisodeCard model={model} />
      </Suspense>
    </aside>
  );
}

/** The signed-in viewer's form (a viewer hole), with their own rating if they gave one. */
export async function ViewerRateForm({ model }: { model: EpisodePageModel }) {
  const { myRating } = await liveData(model).viewer();
  return <RateForm model={model} mine={myRating} isSignedIn />;
}

function RateForm({
  model,
  mine,
  isSignedIn = false,
}: {
  model: EpisodePageModel;
  mine: { stars: number; review: string | null } | null;
  isSignedIn?: boolean;
}) {
  return (
    <RateEpisodeForm
      // A new saved rating from the server resets the form's draft.
      key={mine ? `${mine.stars}:${mine.review ?? ""}` : "none"}
      episodeId={model.episode.id}
      episodeTitle={model.episode.title}
      shareUrl={model.canonicalUrl}
      mine={mine}
      isSignedIn={isSignedIn}
    />
  );
}

/** The share card's height (artwork pair, a two-line caption, the buttons). */
export const SHARE_CARD_HEIGHT = "h-[279px] w-full";

const SHARE_BUTTON =
  "group/share flex flex-1 items-center justify-center gap-2 rounded-lg border border-gray-200 dark:border-dld-white/10 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:border-dld-violet/40 hover:text-dld-violet transition-colors";

/**
 * "Share this episode" — `ShareEpisodeCard`: the gold-ring guest » purple podcast
 * pairing (the campaign guest's photo; for a title-parsed guest, their dLogos
 * photo when the profiles search finds one), then Post / Copy link through the
 * share chokepoint on the CANONICAL URL.
 */
async function ShareEpisodeCard({ model }: { model: EpisodePageModel }) {
  const { episode, podcast } = model;
  const guest = await model.data.campaignGuest();
  const guestName = guest?.name ?? guestNameFromTitle(episode.title);
  const podcastArt = podcast.image_url ?? episode.image_url;
  const soloArt = episode.image_url ?? podcast.image_url;
  const caption = guestName ? `${guestName} on ${podcast.name}` : episode.title;
  const spec: ShareSpec = {
    target: { kind: "content", contentType: "episode", contentId: episode.id, title: episode.title, url: model.canonicalUrl },
    surface: "episode_right_rail",
    url: model.canonicalUrl,
    text: `Listening to "${episode.title}" on dLogos`,
  };

  return (
    <div className={`${GLASS} p-5`}>
      <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">Share this episode</p>
      <div
        className="mb-3 rounded-xl px-4 py-5"
        style={{
          background:
            "radial-gradient(circle at 22% 32%, rgba(130,107,255,0.28), transparent 55%), radial-gradient(circle at 80% 22%, rgba(124,58,237,0.22), transparent 55%), linear-gradient(135deg,#0b0b12,#15151f)",
        }}
      >
        <div className="flex items-center justify-center gap-3">
          {guestName ? (
            <>
              <GuestAvatar name={guestName} imageUrl={guest?.imageUrl} size="xl" />
              <BlinkerArrow size="md" duration={4000} />
              <ShowArtwork name={podcast.name} src={podcastArt} alt={podcast.name} width={54} frameClassName="h-16 w-16" />
            </>
          ) : (
            <ShowArtwork name={podcast.name} src={soloArt} alt={podcast.name} width={70} frameClassName="h-20 w-20" />
          )}
        </div>
        <p className="mt-4 text-center text-sm font-bold leading-snug text-white line-clamp-2">{caption}</p>
      </div>

      <div className="flex gap-2">
        <button type="button" {...share("x", spec)} className={SHARE_BUTTON}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          Post
        </button>
        <button type="button" {...share("copy_link", spec)} className={SHARE_BUTTON}>
          <Link2 className="h-4 w-4 group-data-[copied=true]/share:hidden" />
          <Check className="hidden h-4 w-4 text-dld-violet group-data-[copied=true]/share:block" />
          <span className="group-data-[copied=true]/share:hidden">Copy link</span>
          <span className="hidden group-data-[copied=true]/share:inline">Copied</span>
        </button>
      </div>
    </div>
  );
}
