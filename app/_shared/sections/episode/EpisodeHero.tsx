import { Fragment, Suspense } from "react";
import { ArrowUpRight, Bookmark, Heart, MessageSquare, Sparkles, Star } from "lucide-react";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { profileUrl } from "@/lib/seo/profileUrl";
import { withProfileView } from "@/lib/profile/viewOverride";
import { cn, formatCount, initialsFromName } from "@/utils/utils";
import { formatMs } from "@/lib/episodes/time";
import { action } from "@/app/_shared/primitives/delegated";
import { HexagonVoterAvatar, PodcastGradientBorder, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import type { EpisodeSaveSurface } from "@/app/_shared/lib/episodeSave";
import { DESCRIPTION_ANCHOR, DESCRIPTION_OPEN_PARAM, type EpisodeHeroModel } from "./model";
import { ACTION_BUTTON, ACTION_IDLE, GLASS, seek, type EpisodeActionLook } from "./primitives";
import { WaveformPlayer } from "./islands/WaveformPlayer";
import { ShareMoment } from "./islands/ShareMoment";
import s from "./player.module.css";
import { renderableImage } from "@/lib/images/renderable";

/**
 * THE EPISODE HERO — the server copy of `components/episode/EpisodeHero.tsx`,
 * shared by every page that presents an episode: the episode page (its hero) and
 * the podcast page (its featured episode). The model answers everything but four
 * small pieces, each its own Suspense so nothing above the fold waits on a slower
 * read: the stats strip and the rating chip (ratings + counts), the campaign
 * provenance line (the guest's profile), the saves (the viewer's, a viewer slot:
 * `viewerHoles.tsx`), and the player's chapter ticks and comment markers (streamed INTO the player island,
 * which never remounts).
 *
 * Two densities, by what the episode is to the page:
 * - `full` — the episode IS the page: the page's h1, the show eyebrow, labelled
 *   action pills, the whole summary with its "From the show" toggle.
 * - `compact` — the episode is one part of a page: an h3 under the section's
 *   heading (one line from `sm` up, a too-long title scrolling), secondary icon actions, and no summary: the
 *   page shows it as a card (`BreakdownGlance`).
 *
 * `episodeHref` links out to the episode page: a "View the episode page" icon at
 * the row's end. The play button plays here, in place.
 */

/** How many timestamped fan comments to surface on the waveform (the original's cap). */
const MAX_TIMELINE_MARKERS = 30;
/** Description length above which the original offers a More / Less toggle. */
const DESCRIPTION_CLAMP = 260;

const TOGGLE_LINK = "mt-1 cursor-pointer text-sm font-medium text-dld-violet hover:underline";

export type EpisodeHeroDensity = "full" | "compact";

export interface EpisodeHeroProps {
  model: EpisodeHeroModel;
  density?: EpisodeHeroDensity;
  /** The episode page, when the hero sits on another page: shows View the episode page. */
  episodeHref?: string;
  /** The episode page: the player reads `?t=` and `?play=1` from the URL (a cached hero cannot). */
  fromUrl?: boolean;
  /** The element a timestamp click scrolls back to (the section the hero sits in). */
  anchorId?: string;
  /** Where the saves are tracked from (`episode_v1:save_toggled`). */
  saveSurface?: EpisodeSaveSurface;
}

export function EpisodeHero({
  model,
  density = "full",
  episodeHref,
  fromUrl = false,
  anchorId = "overview",
  saveSurface = "episode_hero",
}: EpisodeHeroProps) {
  const { episode, podcast } = model;
  const compact = density === "compact";
  // A placeholder episode image falls through to the show's artwork; with neither, the initials tile.
  const heroImage = renderableImage(episode.image_url, "show") ?? podcast.image_url;
  const look: EpisodeActionLook = compact ? "icon" : "pill";
  const Title = compact ? "h3" : "h1";
  const saveProps = { episodeId: episode.id, look, surface: saveSurface };

  const body = (
    <div className={cn("grid items-start", compact ? "gap-6 md:grid-cols-[200px_minmax(0,1fr)]" : "gap-8 lg:grid-cols-[280px_minmax(0,1fr)]")}>
      {/* LEFT — artwork + social proof + campaign provenance */}
      <div className={cn("flex flex-col gap-3", compact && "max-w-[200px]")}>
        <PodcastGradientBorder className="w-full">
          <ShowArtwork
            name={podcast.name}
            src={heroImage}
            alt={episode.title}
            width={compact ? 200 : 320}
            priority={!compact}
            sizes={compact ? "200px" : "(min-width: 1024px) 320px, 45vw"}
            className="rounded-[8px]"
          />
        </PodcastGradientBorder>
        <Suspense fallback={<Bone className="h-5 w-40 rounded-full" />}>
          <StatsStrip model={model} />
        </Suspense>
        <Suspense fallback={<Bone className="h-4 w-56 max-w-full rounded-full" />}>
          <CampaignLine model={model} />
        </Suspense>
      </div>

      {/* RIGHT — eyebrow, title, meta, player, actions, summary */}
      <div className="min-w-0">
        {!compact && (
          <SiteLink
            href={`/podcasts/${podcast.slug}`}
            className="text-xs font-semibold uppercase tracking-wider text-dld-violet hover:underline"
          >
            {podcast.name}
          </SiteLink>
        )}

        {compact ? (
          <Title title={episode.title} className={`${s.marquee} font-author text-2xl font-bold leading-tight sm:text-3xl`}>
            <span>{episode.title}</span>
          </Title>
        ) : (
          <Title className="mt-2 font-author text-3xl font-bold leading-tight sm:text-5xl">{episode.title}</Title>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
          {model.dateLabel && <span>{model.dateLabel}</span>}
          {model.durationLabel && (
            <>
              <span aria-hidden className="text-gray-300 dark:text-gray-600">
                ·
              </span>
              <span>{model.durationLabel}</span>
            </>
          )}
          <Suspense fallback={<Bone className="h-4 w-20 rounded-full" />}>
            <RatingChip model={model} />
          </Suspense>
        </div>

        <TaxonomyChips categories={episode.categories} tags={episode.tags} className="mt-3" />

        <div className={compact ? "mt-4" : "mt-6"}>
          {episode.audio_url ? (
            <WaveformPlayer
              audioUrl={episode.audio_url}
              title={episode.title}
              episodeId={episode.id}
              durationSeconds={episode.duration_seconds}
              initialSeconds={model.momentSeconds}
              fromUrl={fromUrl}
              scrollAnchorId={anchorId}
            >
              {/* Ticks and markers positioned absolutely over the waveform: no space to hold. */}
              <Suspense fallback={null}>
                <PlayerMarks model={model} />
              </Suspense>
            </WaveformPlayer>
          ) : (
            <div className={`${GLASS} px-4 py-3`}>
              <p className="text-sm text-gray-500">No audio available for this episode.</p>
            </div>
          )}
        </div>

        {/* Actions — the saves and the moment share; on another page, the way to the episode page closes the row. */}
        <div className={cn("flex flex-wrap items-center", compact ? "mt-3 gap-2" : "mt-4 gap-3")}>
          <ViewerSlot id={`episode-saves:${episode.id}`} args={{ look, surface: saveSurface }}>
            <EpisodeSaveButtons {...saveProps} favorite={false} watchlist={false} />
          </ViewerSlot>
          {episode.audio_url && (
            <ShareMoment
              episode={{ id: episode.id, title: episode.title, slug: episode.slug }}
              podcast={{ slug: podcast.slug, name: podcast.name }}
              look={look}
            />
          )}
          {episodeHref && (
            <HoverTip label="View the episode page" className="ml-auto">
              <SiteLink href={episodeHref} aria-label="View the episode page" className={`${ACTION_BUTTON.icon} ${ACTION_IDLE}`}>
                <ArrowUpRight className="h-4 w-4" />
              </SiteLink>
            </HoverTip>
          )}
        </div>

        <Summary model={model} compact={compact} />
      </div>
    </div>
  );

  if (compact) return body;
  return (
    <div className="scroll-mt-28 bg-gradient-to-b from-dld-violet/[0.06] to-transparent dark:from-dld-violet/[0.08]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-8">{body}</div>
    </div>
  );
}

/**
 * The AI summary is the primary copy when present; the RSS description is demoted
 * behind "From the show". Compact shows neither (the page's summary card links here).
 * `?description=1` shows the description whole (`OpenFlag`).
 */
function Summary({ model, compact }: { model: EpisodeHeroModel; compact: boolean }) {
  const { episode } = model;
  const description = episode.description ?? "";
  if (compact) return null;
  if (episode.ai_summary) {
    return (
      <div id={DESCRIPTION_ANCHOR} className="mt-6 scroll-mt-28">
        <SummaryEyebrow />
        <p className="mt-1.5 text-sm leading-relaxed text-gray-700 dark:text-gray-300">{episode.ai_summary}</p>
        {description && (
          <div className="mt-4">
            <OpenFlag />
            <input id="episode-from-show" type="checkbox" className="peer sr-only" />
            <p className={`${s.whenOpen} hidden text-gray-600 dark:text-gray-300 peer-checked:block`}>{description}</p>
            <label htmlFor="episode-from-show" className={`${s.toggle} ${TOGGLE_LINK} inline-block peer-checked:hidden`}>
              From the show
            </label>
            <label htmlFor="episode-from-show" className={`${s.toggle} ${TOGGLE_LINK} hidden peer-checked:inline-block`}>
              Less — From the show
            </label>
          </div>
        )}
      </div>
    );
  }
  if (!description) return null;
  return (
    <div id={DESCRIPTION_ANCHOR} className="mt-6 scroll-mt-28">
      {description.length > DESCRIPTION_CLAMP ? (
        <>
          <OpenFlag />
          <input id="episode-description" type="checkbox" className="peer sr-only" />
          <p className={`${s.whenOpen} line-clamp-3 text-gray-600 dark:text-gray-300 peer-checked:line-clamp-none`}>{description}</p>
          <label htmlFor="episode-description" className={`${s.toggle} ${TOGGLE_LINK} inline-block peer-checked:hidden`}>
            More
          </label>
          <label htmlFor="episode-description" className={`${s.toggle} ${TOGGLE_LINK} hidden peer-checked:inline-block`}>
            Less
          </label>
        </>
      ) : (
        <p className="text-gray-600 dark:text-gray-300">{description}</p>
      )}
    </div>
  );
}

/** Shown by `PageEffects` when the URL says `?description=1`: opens the description after it. */
function OpenFlag() {
  return <span data-url-flag={DESCRIPTION_OPEN_PARAM} hidden className={s.openFlag} suppressHydrationWarning />;
}

function SummaryEyebrow() {
  return (
    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-dld-goldInk">
      <Sparkles className="h-3.5 w-3.5" aria-hidden />
      The episode in 30 seconds
    </p>
  );
}

// ─── Deferred pieces ────────────────────────────────────────────────────────

function Stat({ icon, value, label, accent }: { icon: React.ReactNode; value: string; label: string; accent: string }) {
  return (
    <span aria-label={label} title={label} className="flex items-center gap-1.5 text-sm font-semibold text-gray-600 dark:text-gray-300">
      <span className={accent}>{icon}</span>
      {value}
    </span>
  );
}

/** `EpisodeStatsStrip`: favorites always (it's the invitation); the rest once they have signal. */
async function StatsStrip({ model }: { model: EpisodeHeroModel }) {
  const [stats, rating] = await Promise.all([model.data.stats(), model.data.ratings()]);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Stat
        icon={<Star className="h-4 w-4" fill="currentColor" />}
        value={formatCount(stats.favorites)}
        label={`Favorited by ${stats.favorites.toLocaleString("en-US")} fans`}
        accent="text-dld-goldInk"
      />
      {stats.watchlist > 0 && (
        <Stat
          icon={<Bookmark className="h-4 w-4" fill="currentColor" />}
          value={formatCount(stats.watchlist)}
          label={`On ${stats.watchlist.toLocaleString("en-US")} listen-later lists`}
          accent="text-dld-violet"
        />
      )}
      {rating.average !== null && rating.count > 0 && (
        <Stat
          icon={<Star className="h-4 w-4" fill="currentColor" />}
          value={String(rating.average)}
          label={`Rated ${rating.average} by ${rating.count.toLocaleString("en-US")} fans`}
          accent="text-dld-goldInk"
        />
      )}
      {stats.notes > 0 && (
        <Stat
          icon={<MessageSquare className="h-4 w-4" fill="currentColor" />}
          value={formatCount(stats.notes)}
          label={`${stats.notes.toLocaleString("en-US")} fan notes`}
          accent="text-teal-400"
        />
      )}
    </div>
  );
}

/** "Fan-funded · born from a campaign for X →" — linked to the guest's speaker profile, by slug. */
async function CampaignLine({ model }: { model: EpisodeHeroModel }) {
  const guest = await model.data.campaignGuest();
  if (!guest?.slug) return null;
  return (
    <SiteLink
      href={withProfileView(profileUrl(guest.slug), "speaker")}
      className="text-[11px] font-semibold uppercase tracking-wider text-dld-goldInk hover:underline"
    >
      Fan-funded · born from a campaign for {guest.name} →
    </SiteLink>
  );
}

async function RatingChip({ model }: { model: EpisodeHeroModel }) {
  const rating = await model.data.ratings();
  if (!(rating.count > 0 && rating.average !== null)) return null;
  return (
    <>
      <span aria-hidden className="text-gray-300 dark:text-gray-600">
        ·
      </span>
      <span className="font-semibold text-dld-goldInk">
        ★ {rating.average} ({rating.count})
      </span>
    </>
  );
}

/** The waveform's chapter ticks and timestamped fan comments (the newest 30), positioned by `--at` / `--duration`. */
async function PlayerMarks({ model }: { model: EpisodeHeroModel }) {
  const [{ chapters }, comments] = await Promise.all([model.data.breakdown(), model.data.comments()]);
  const markers = comments.filter((c) => c.timestamp_ms !== null).slice(0, MAX_TIMELINE_MARKERS);
  return (
    <>
      {chapters.map((c, i) => (
        <span
          key={`ch-${i}`}
          className={`${s.at} pointer-events-none absolute top-0 h-full w-px bg-dld-gold2/70`}
          style={{ "--at": c.start_ms / 1000 } as React.CSSProperties}
          title={c.title}
        />
      ))}
      {markers.map((m) => {
        const ms = m.timestamp_ms as number;
        return (
          <button
            key={m.id}
            type="button"
            {...seek(ms / 1000, { quiet: true })}
            className={`${s.at} group/marker absolute -bottom-0.5 z-10 -translate-x-1/2`}
            style={{ "--at": ms / 1000 } as React.CSSProperties}
            aria-label={`Comment at ${formatMs(ms)}`}
          >
            <HexagonVoterAvatar src={m.author.image_url} initials={initialsFromName(m.author.name ?? m.author.username)} size="xs" />
            <span className="pointer-events-none invisible absolute bottom-5 left-1/2 z-20 w-44 -translate-x-1/2 opacity-0 transition group-hover/marker:visible group-hover/marker:opacity-100">
              <span className="block truncate rounded-lg bg-gray-900 px-2.5 py-1.5 text-left text-[11px] leading-snug text-white shadow-xl dark:bg-neutral-800">
                <span className="font-mono text-[9px] text-teal-300">{formatMs(ms)}</span> {m.content}
              </span>
            </span>
          </button>
        );
      })}
    </>
  );
}

type SaveProps = { episodeId: string; look: EpisodeActionLook; surface: EpisodeSaveSurface };

const SAVE_LABELS = {
  favorite: { idle: "Favorite", active: "Favorited" },
  watchlist: { idle: "Listen later", active: "Saved" },
} as const;

const SAVE_ACTIVE = {
  favorite: "border-rose-400 bg-rose-50 text-rose-500 dark:bg-rose-950/20",
  watchlist: "border-dld-violet bg-dld-violet/10 text-dld-violet",
} as const;

/** `EpisodeSaveButton` ×2 (favorite, listen later) as delegated `episode-save` actions — labelled pills or icon buttons. */
export function EpisodeSaveButtons({ episodeId, look, surface, favorite, watchlist }: SaveProps & { favorite: boolean; watchlist: boolean }) {
  return (
    <>
      {(["favorite", "watchlist"] as const).map((kind) => {
        const active = kind === "favorite" ? favorite : watchlist;
        const Icon = kind === "favorite" ? Heart : Bookmark;
        const label = active ? SAVE_LABELS[kind].active : SAVE_LABELS[kind].idle;
        const button = (
          <button
            type="button"
            {...action("episode-save", { episodeId, kind, saved: String(active), surface })}
            aria-label={label}
            aria-pressed={active}
            className={`${ACTION_BUTTON[look]} ${active ? SAVE_ACTIVE[kind] : ACTION_IDLE}`}
          >
            <Icon className="h-4 w-4" fill={active ? "currentColor" : "none"} />
            {look === "pill" && <span>{label}</span>}
          </button>
        );
        return look === "icon" ? (
          <HoverTip key={kind} label={label}>
            {button}
          </HoverTip>
        ) : (
          <Fragment key={kind}>{button}</Fragment>
        );
      })}
    </>
  );
}
