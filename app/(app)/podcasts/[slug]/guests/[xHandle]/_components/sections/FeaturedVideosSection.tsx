import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import Image from "next/image";
import { Megaphone, Mic } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { splitVideosForFeaturedSection } from "@/lib/nomination/featuredVideos";
import type { NominationVideo } from "@/services/media";
import { cn, getInitials } from "@/utils/utils";
import type { LiveRequest, EntitySectionProps } from "../../_lib/sectionTypes";
import type { NominationViewer } from "../../_lib/types";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { dialog } from "../primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { flowHrefOf } from "../../_lib/flowHrefs";
import { imageUrlOr } from "@/lib/images/renderable";
import { CopyVideoLinkButton } from "../primitives/CopyVideoLinkButton";
import { videoPermalink } from "../../_lib/videoPermalink";

/**
 * "Featured Videos" — server copy of
 * `components/nomination/NominationFeaturedVideosSection.tsx`.
 *
 * Every "Add your voice" is a link into the nominate flow locked to recording (the Pages
 * route's `handleOpenRecordFlow`); a tile opens the lazily loaded playback
 * dialog. Each tile carries a copy-link button for its permalink (`?video=<id>`,
 * which opens that video on arrival). The admin candidate tray and feature stars
 * are not rendered.
 */

const DEFAULT_TITLE = "Featured Videos";
const EMPTY_HEADLINE = "Be the first to add your voice to this conversation";

function getVoterName(video: NominationVideo): string {
  const sig = video.signature;
  if (!sig) return "Supporter";
  const fromDisplay = sig.display_name?.trim();
  if (fromDisplay) return fromDisplay;
  const composed = `${sig.first_name ?? ""} ${sig.last_name ?? ""}`.trim();
  return composed || "Supporter";
}

export async function FeaturedVideosSection({ model, live }: EntitySectionProps & { live: LiveRequest }) {
  const sections = await model.data.sections();
  const { featured } = splitVideosForFeaturedSection((sections.videos ?? []) as NominationVideo[]);
  const hasFeatured = featured.length > 0;

  const title = model.titleFor("featured_videos") ?? DEFAULT_TITLE;
  const subtitle = model.subtitleFor("featured_videos");
  const speakerName = model.nomineeName.trim();
  const defaultPrompt = speakerName ? `Can you share why ${speakerName} matters to you?` : "Can you share why you care?";
  const recordHref = flowHrefOf(model.flowInput, "record");

  return (
    <SectionShell
      title={title}
      subtitle={subtitle}
      headerRight={
        <div className="flex items-center gap-2">
          <SiteLink href={recordHref} className={cn(buttonVariants({ variant: "primary", size: "sm" }), "whitespace-nowrap")}>
            <span className="relative z-10 flex items-center justify-center gap-2">
              <Megaphone className="w-4 h-4" />
              Add your voice
            </span>
          </SiteLink>
        </div>
      }
    >
      <div className="pt-4">
        {hasFeatured ? (
          <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-4 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-color:#7c3aed_transparent] [scrollbar-width:thin]">
            {featured.map((video) => (
              <VideoTile key={video.id} video={video} permalink={videoPermalink(model.shareUrl, video.id)} />
            ))}
            <AddYourVoiceTile
              href={recordHref}
              prompt={
                <ViewerSlot id="video-prompt" as="span">
                  {defaultPrompt}
                </ViewerSlot>
              }
            />
          </div>
        ) : (
          <FeaturedEmptyCard href={recordHref} />
        )}
      </div>
    </SectionShell>
  );
}

/** The signed-in fan greeted by name (a viewer hole); null keeps the cached prompt. */
export async function ViewerPrompt({ state }: { state: Promise<NominationViewer | null> }) {
  const resolved = await state;
  const greetName = (resolved?.profile?.first_name ?? "").trim();
  return greetName ? <>{`${greetName}, can you share why you care?`}</> : null;
}

// Portrait tile: full-bleed poster (or audio gradient) behind a full-size play
// button, with a non-interactive voter chip on top.
function VideoTile({ video, permalink }: { video: NominationVideo; permalink: string }) {
  const voterName = getVoterName(video);
  const initials = getInitials(voterName);
  const posterUrl =
    video.media_type === "video" && video.mux_playback_id
      ? imageUrlOr(`https://image.mux.com/${video.mux_playback_id}/thumbnail.jpg?width=400&height=600&fit_mode=smartcrop`, "")
      : null;

  return (
    <div className="group relative shrink-0 snap-start w-[148px] sm:w-[180px] aspect-[3/4] rounded-xl overflow-hidden border border-gray-200 dark:border-dld-white/10 bg-gray-100 dark:bg-dld-white/[0.04]">
      {posterUrl ? (
        <Image
          src={posterUrl}
          alt=""
          fill
          sizes="(min-width: 640px) 180px, 148px"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          loading="lazy"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-dld-violet/30 to-dld-violet/10">
          <Mic className="w-10 h-10 text-dld-violet" />
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

      <button
        type="button"
        {...dialog("video", {
          playbackId: video.mux_playback_id,
          mediaType: video.media_type,
          voterName,
          voterAvatarUrl: video.signature?.signer?.avatar_url ?? null,
          permalink,
        })}
        data-video-id={video.id}
        aria-label={`Play ${video.media_type} from ${voterName}`}
        className="absolute inset-0 z-10 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-dld-violet/60"
      />

      <CopyVideoLinkButton
        permalink={permalink}
        videoId={video.id}
        voterName={voterName}
        className="absolute top-2 right-2 z-20 bg-black/50 text-white hover:bg-black/70"
      />

      <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-20 flex items-center gap-2">
        <HexagonVoterAvatar src={video.signature?.signer?.avatar_url ?? undefined} initials={initials} size="sm" />
        <span className="min-w-0 truncate text-xs font-semibold text-white drop-shadow">{voterName}</span>
      </div>
    </div>
  );
}

// Restrained CTA tile shown at the end of a populated strip.
function AddYourVoiceTile({ href, prompt }: { href: string; prompt: React.ReactNode }) {
  return (
    <SiteLink
      href={href}
      className="group shrink-0 snap-start w-[200px] sm:w-[240px] aspect-[3/4] rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:border-gray-300 dark:hover:border-dld-white/20 cursor-pointer focus:outline-none focus:ring-2 focus:ring-dld-violet/40 transition-colors flex flex-col items-center justify-center gap-3 px-5 text-center"
      aria-label="Add your voice"
    >
      <Megaphone className="w-6 h-6 text-dld-goldInk" />
      <p className="text-[15px] leading-relaxed text-gray-900 dark:text-white">{prompt}</p>
      <span className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-dld-btn2 text-dld-ink group-hover:bg-dld-btn2Hover text-sm font-medium font-author transition-colors">
        Add your voice
      </span>
    </SiteLink>
  );
}

// Full-width encouraging card shown when no videos are featured yet.
function FeaturedEmptyCard({ href }: { href: string }) {
  return (
    <div className="w-full rounded-2xl border border-[#342249]/10 dark:border-dld-white/10 bg-gradient-to-br from-dld-gold1/10 via-white to-white dark:from-dld-gold2/[0.06] dark:via-dld-white/[0.03] dark:to-dld-white/[0.03] px-6 py-10 sm:py-12 flex flex-col items-center text-center gap-4">
      <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-dld-gold2/15 text-dld-goldInk">
        <Megaphone className="w-7 h-7" />
      </span>
      <div className="space-y-1.5 max-w-md">
        <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">{EMPTY_HEADLINE}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Record a short video telling everyone why this dialogue should happen. Your clip gets featured right here.
        </p>
      </div>
      <SiteLink href={href} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "whitespace-nowrap")}>
        <span className="relative z-10 flex items-center justify-center gap-2">
          <Megaphone className="w-4 h-4" />
          Add your voice
        </span>
      </SiteLink>
    </div>
  );
}
