import { Fragment, Suspense } from "react";
import { ChevronDown, ChevronUp, HelpCircle, Info, Lightbulb, Share2, Trophy } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { Skeleton } from "@/components/ui/skeleton";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { mapNominationsToV3Nominees, mapPodcastToV3Meta, mapTopFansToV3Contributors } from "@/lib/podcast/v3Mappers";
import type { V3PodcastMeta } from "@/lib/podcast/v3Types";
import type { ShareContext } from "@/app/_shared/share/shareContext";
import { pickTopThree } from "@/lib/play/podium";
import { TopThreePodium, TopThreePodiumSkeleton } from "@/app/_shared/sections/play/TopThreePodium";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { HexagonVoterAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { OverflowProbe } from "@/app/_shared/islands/OverflowProbe";
import { wellFormed } from "@/app/_shared/lib/text";
import { cn } from "@/utils/utils";
import { dialog } from "../primitives/delegated";
import { SocialIcon } from "@/app/_shared/primitives/SocialIcon";
import type { SectionProps } from "../../_lib/sectionTypes";
import { NOMINATIONS_PAGE_SIZE } from "../../_lib/loaders/bundles";
import { descriptionMore } from "../../_lib/skeletonFit";
import { liveData } from "../../_lib/liveModel";

/**
 * The podcast hero — server copy of `components/podcast/v3/V3Hero.tsx` plus the
 * activity feed `V3PodcastPage` passes it as children. Same markup and classes;
 * the admin tools (inline title/host/description/category editors, the image
 * upload, "Seed with AI") are not here (Admin Hub, finalization F3).
 *
 * Everything the gate answers renders at once (entity tier): artwork, social
 * links, title, hosts, taxonomy, description, the CTA. The top-three podium over
 * the CTA and the preview cards read their own cached slice through their own
 * Suspense (content tier); the stats line under the description is a live hole. The activity ticker moved out of
 * the hero onto the live band, now its own layout section (Kairon, `PlaySections`).
 *
 * Two behaviours that measured the DOM:
 * - The description's "More" toggle (a checkbox) shows when the text overflows
 *   two lines: estimated from its length per breakpoint for the first paint
 *   (~50 characters a line below `md`, ~95 at `max-w-2xl`), then measured by
 *   the `OverflowProbe` island, as the original measures it.
 * - The artwork is the shared `ShowArtwork`: missing art, or art that fails
 *   (`ImageFallbacks`), shows the show's initials tile.
 */

/** `V3Hero`'s own number formatter (1.2K / 3.4M). */
function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

const CARD =
  "relative rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200";
const CARD_TITLE = "text-[11px] font-medium text-gray-500 uppercase tracking-wider";
const VIEW_ALL = "relative z-10 text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors";
const ROW_SHARE = "relative z-10 text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5";

function shareAttrs(context: ShareContext) {
  return dialog("share", { context: JSON.stringify(context) });
}

/** "Hosted by …": each linked host (podcast_hosts) links to their speaker page. A show
 *  with no linked hosts shows its host text (podcasts.host, else the feed author) unlinked. */
function Hosts({ meta }: { meta: V3PodcastMeta }) {
  const className = "text-dld-goldInk hover:text-dld-gold1 transition-colors font-medium";
  if (meta.hosts.length === 0) {
    if (!meta.host) return null;
    return (
      <p className="text-dld-goldInk/70 text-sm mb-3">
        Hosted by <span className="text-dld-goldInk font-medium">{meta.host}</span>
      </p>
    );
  }
  return (
    <p className="text-dld-goldInk/70 text-sm mb-3">
      Hosted by{" "}
      {meta.hosts.map((h, i) => (
        <Fragment key={h.profile_id}>
          {i > 0 && (i === meta.hosts.length - 1 ? " & " : ", ")}
          <SiteLink href={`/profiles/${h.slug}`} className={className}>
            {h.name}
          </SiteLink>
        </Fragment>
      ))}
    </p>
  );
}

/** The server counts the description's lines at the phone's and the desktop's widths (`descriptionMore`,
 *  `textFit`: the first paint, no JS, and the skeleton fit's answer); `OverflowProbe` then measures, as the
 *  original does, and `data-overflow` decides at any other width. */
function Description({ text }: { text: string }) {
  const { mobile, desktop } = descriptionMore(text);
  return (
    <div className="group/desc mb-4 max-w-2xl" data-clamp-root>
      <input id="hero-desc-more" type="checkbox" className="sr-only" aria-label="Show full description" />
      <p data-clamp className="text-gray-700 dark:text-gray-300 text-sm leading-relaxed line-clamp-2 group-has-[#hero-desc-more:checked]/desc:line-clamp-none">
        {text}
      </p>
      <OverflowProbe />
      <label
        htmlFor="hero-desc-more"
        className={cn(
          "mt-1 flex w-fit cursor-pointer items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors",
          !mobile && "hidden",
          mobile && !desktop && "md:hidden",
          "group-data-[overflow=true]/desc:!flex group-data-[overflow=false]/desc:!hidden",
        )}
      >
        <span className="inline-flex items-center gap-1 group-has-[#hero-desc-more:checked]/desc:hidden">
          More <ChevronDown className="w-3 h-3" />
        </span>
        <span className="hidden items-center gap-1 group-has-[#hero-desc-more:checked]/desc:inline-flex">
          Less <ChevronUp className="w-3 h-3" />
        </span>
      </label>
    </div>
  );
}

/**
 * A live hole: the show's numbers, one line under the description (`V3Hero`, 2026-09-28): each stat the hero config shows. A
 * zero is left out: "0 fans" beside a thousand votes reads as broken, not as a fact worth the space.
 */
async function HeroStatsLine({ model }: SectionProps) {
  const stats = await liveData(model).stats();
  const flags = model.heroStats;
  const cells = [
    flags.nominations && { label: stats.guestNominations === 1 ? "guest nominated" : "guests nominated", value: formatNumber(stats.guestNominations) },
    flags.votes && { label: stats.totalVotes === 1 ? "vote" : "votes", value: formatNumber(stats.totalVotes) },
    flags.questions && { label: stats.questionsCovered === 1 ? "question" : "questions", value: formatNumber(stats.questionsCovered) },
    // The page has no active-fan count (`V3PodcastPage` passes 0), so the fans cell is always a zero, left out.
  ].filter((c): c is { label: string; value: string } => Boolean(c) && (c as { value: string }).value !== "0");
  if (cells.length === 0) return null;
  return (
    <div className="-mt-1 mb-2 flex flex-wrap items-baseline gap-x-5 gap-y-1" data-hero-stats>
      {cells.map((c) => (
        <span key={c.label} className="text-[14px] text-gray-500 dark:text-gray-400">
          <span className="font-author text-[20px] font-semibold tabular-nums text-gray-900 dark:text-white">{c.value}</span> {c.label}
        </span>
      ))}
    </div>
  );
}

/** The three most-voted guests, from the board's first page (`V3PodcastPage`'s `pickTopThree` over its rows). */
async function HeroPodium({ model }: SectionProps) {
  const rows = await model.data.nominations(NOMINATIONS_PAGE_SIZE).then(
    (r) => r.rows,
    () => [],
  );
  const nominees = mapNominationsToV3Nominees(rows, model.podcast.categories ?? []);
  const top = pickTopThree(nominees, (n) => n.voteCount, (n) => n.rank);
  return (
    <TopThreePodium
      kind="person"
      items={top.map((n) => ({ key: n.slug || n.xHandle || n.name, name: n.name, imageUrl: n.image || null, votes: n.voteCount }))}
      openLabel="See the guest ranking"
      href="#nominations"
    />
  );
}

/** The stats line's two leading cells, at the line's height. */
function HeroStatsLineSkeleton() {
  return (
    <div className="-mt-1 mb-2 flex gap-x-5 py-[3px]" aria-hidden="true">
      <Skeleton className="h-6 w-40 rounded bg-gray-200 dark:bg-gray-800" />
      <Skeleton className="h-6 w-24 rounded bg-gray-200 dark:bg-gray-800" />
    </div>
  );
}

function PreviewRowsSkeleton({ avatar }: { avatar: "round" | "topic" }) {
  return (
    <>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2">
          <Skeleton className="w-3 h-3 rounded bg-gray-200 dark:bg-gray-800" />
          <Skeleton className={cn("rounded-full bg-gray-200 dark:bg-gray-800 shrink-0", avatar === "topic" ? "w-6 h-6" : "w-8 h-8")} />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-24 rounded bg-gray-200 dark:bg-gray-800" />
            <Skeleton className="h-2.5 w-16 rounded bg-gray-200 dark:bg-gray-800" />
          </div>
          <Skeleton className="h-4 w-8 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
      ))}
    </>
  );
}

async function TopTopicRows({ model }: SectionProps) {
  const topics = await model.data.heroTopics();
  return (
    <>
      {topics.slice(0, 3).map((topic, i) => (
        <div key={topic.id} className="flex items-start gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
          <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3 pt-0.5">#{i + 1}</span>
          <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${topic.type === "question" ? "bg-cyan-500/15" : "bg-amber-500/15"}`}>
            {topic.type === "question" ? <HelpCircle className="w-3 h-3 text-cyan-500" /> : <Lightbulb className="w-3 h-3 text-amber-500" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-gray-900 dark:text-white leading-snug line-clamp-3">{topic.text}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">{topic.submitter.name}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <div className="flex items-center gap-0.5 text-dld-violet">
              <ChevronUp className="w-3 h-3" />
              <span className="text-xs font-semibold">{topic.upvotes}</span>
            </div>
            <button
              type="button"
              {...shareAttrs({ type: "topic", text: topic.text, topicType: topic.type, upvotes: topic.upvotes, submitter: topic.submitter.name, guestContext: topic.guestContext })}
              className={ROW_SHARE}
            >
              <Share2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

async function TopFanRows({ model }: SectionProps) {
  const contributors = mapTopFansToV3Contributors(await model.data.topFans());
  return (
    <>
      {contributors.slice(0, 3).map((contrib) => (
        <div key={contrib.user.handle || contrib.user.name} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
          <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3">#{contrib.rank}</span>
          <HexagonVoterAvatar src={null} initials={wellFormed(contrib.user.name.charAt(0))} size="sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{contrib.user.name}</p>
          </div>
          <div className="flex items-center gap-0.5 text-dld-goldInk flex-shrink-0">
            <Trophy className="w-3 h-3" />
            <span className="text-xs font-semibold">{formatNumber(contrib.points)}</span>
          </div>
        </div>
      ))}
    </>
  );
}

/** The preview cards. "Most Anticipated Guests" is permanently off in the original. */
function PreviewCards({ model }: SectionProps) {
  if (!model.heroTopicsCard && !model.heroFansCard) return null;
  return (
    <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
      {model.heroTopicsCard && (
        <div className={CARD}>
          {/* The original makes the whole card a scroll-to; a stretched anchor does the same. */}
          <a href="#shape" className="absolute inset-0 rounded-xl" aria-label="View all topics and questions" />
          <div className="flex items-center justify-between mb-3">
            <p className={CARD_TITLE}>Trending Topics and Questions</p>
            <a href="#shape" className={VIEW_ALL}>
              View all
            </a>
          </div>
          <div className="space-y-2">
            <Suspense fallback={<PreviewRowsSkeleton avatar="topic" />}>
              <TopTopicRows model={model} />
            </Suspense>
          </div>
        </div>
      )}
      {model.heroFansCard && (
        <div className={CARD}>
          <a href="#community" className="absolute inset-0 rounded-xl" aria-label="View all featured fans" />
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <p className={CARD_TITLE}>Featured Fans</p>
              <HoverTip
                label="Earned by suggesting guests, asking great questions, and spreading the word"
                bubbleClassName="max-w-[200px] text-center"
                className="relative z-10"
              >
                <span className="text-gray-400 dark:text-gray-600">
                  <Info className="w-3 h-3" />
                </span>
              </HoverTip>
            </div>
            <a href="#community" className={VIEW_ALL}>
              View all
            </a>
          </div>
          <div className="space-y-1">
            <Suspense fallback={<PreviewRowsSkeleton avatar="round" />}>
              <TopFanRows model={model} />
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}

export function HeroSection({ model }: SectionProps) {
  const { podcast } = model;
  const meta = mapPodcastToV3Meta(podcast);

  return (
    <div className="relative py-6 sm:py-12 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-b from-dld-violet/5 via-transparent to-transparent pointer-events-none" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row gap-6 md:gap-8">
          {/* Left: artwork + social links */}
          <div className="flex-shrink-0 flex flex-col items-center md:items-start gap-3">
            <div
              className="rounded-xl p-[2px] flex-shrink-0 shadow-lg shadow-dld-violet/10 w-32 sm:w-40"
              style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
            >
              <div className="rounded-[10px] p-[3px] bg-[#0e0b16]">
                <ShowArtwork name={meta.name} src={meta.image} alt={meta.name} width={160} sizes="(max-width: 640px) 128px, 160px" priority className="h-32 rounded-lg aspect-auto sm:h-40" />
              </div>
            </div>
            <div className="w-32 sm:w-40">
              <div className="grid grid-cols-4 gap-1.5 w-full justify-items-center">
                {meta.socialLinks.map((link, idx) => (
                  <a
                    key={`${link.platform}-${idx}`}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-lg dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/5 hover:bg-gray-100 dark:hover:bg-dld-white/10 border border-gray-200 dark:border-dld-white/10 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                    title={link.name}
                  >
                    <SocialIcon platform={link.platform} customIconUrl={link.customIconUrl} />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Middle: info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start gap-3 mb-1">
              <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white font-author">{meta.name}</h1>
            </div>
            <Hosts meta={meta} />
            <TaxonomyChips categories={meta.genreTags} tags={meta.tags} max={6} className="mb-4 gap-1.5" />
            <Description text={meta.zeitgeistBio} />
            {model.heroStatsLine && (
              <Suspense fallback={<HeroStatsLineSkeleton />}>
                <HeroStatsLine model={model} />
              </Suspense>
            )}
          </div>

          {/* Right: top guests podium + the one primary action. On mobile this column stacks under
              the description, so the podium lands just above the button. The podium's only job is to lead to
              the Guests board, so it shows only when the board does. */}
          <div className="flex flex-col gap-3 flex-shrink-0">
            {model.visible("nominations") && (
              <Suspense fallback={<TopThreePodiumSkeleton kind="person" />}>
                <HeroPodium model={model} />
              </Suspense>
            )}
            <SiteLink href={model.nominateHref} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "md:!h-9 md:!text-base")}>
              <div className="relative z-10 flex items-center justify-center gap-2">
                <ChevronUp className="w-4 h-4" />
                Nominate a Guest
              </div>
            </SiteLink>
          </div>
        </div>

        <PreviewCards model={model} />
      </div>
    </div>
  );
}
