import { Bone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { SECTION_CONTAINER } from "@/app/_shared/primitives/SectionFrame";
import { SECTION_NAV_BODY } from "@/app/_shared/sections/sectionNav/SectionNav";

/**
 * THE PAGE'S REGION SKELETONS — each the final size of the region that replaces it, at 390 and
 * 1440 px, for typical data (JRE: two lines of description, the stats line, the podium and the
 * CTA), measured with `npm run check:skeletons`. A skeleton root carries `data-skeleton="<id>"`,
 * its region `data-skeleton-target="<id>"`. The section skeletons are the registry's
 * (`_lib/sectionRegistry.tsx`).
 */

/** The section nav's body: pills, the star and share buttons (the bar and back link are static). */
export function NavBodySkeleton() {
  return (
    <div {...skeletonId("nav")} aria-hidden="true" className={SECTION_NAV_BODY}>
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {[72, 60, 56, 72, 64, 72].map((w, i) => (
          <Bone key={i} className="h-[28px] shrink-0 rounded-lg" style={{ width: w }} />
        ))}
      </div>
      <div className="mx-1 h-4 w-px shrink-0 bg-gray-300 dark:bg-dld-violet/20" />
      <Bone className="m-1.5 h-4 w-4 shrink-0 rounded" />
      <Bone className="m-1.5 h-4 w-4 shrink-0 rounded" />
    </div>
  );
}

/** The hero: artwork + socials, title, hosts, chips, description, stats line, podium + CTA; then
 *  the pledge line under it. Sized for JRE; the lines that vary by show read the skeleton fit's
 *  variables (`_lib/skeletonFit.ts`): the social rows, the hosts line, the description's "More",
 *  the stats line, the podium and the pledge line. */
export function HeroSkeleton() {
  return (
    <>
      <HeroBodySkeleton />
      <PledgeLineSkeleton />
    </>
  );
}

/** The pledge line under the hero (its own boundary): hidden for a show without pledges (`--sk-d-pledge`). */
export function PledgeLineSkeleton() {
  return (
    <div {...skeletonId("pledge-line")} aria-hidden="true" className={`${SECTION_CONTAINER} pb-2 [display:var(--sk-d-pledge,block)]`}>
      <Bone className="h-[19px] w-80 max-w-full rounded-full sm:h-5" />
    </div>
  );
}

function HeroBodySkeleton() {
  return (
    <div {...skeletonId("hero")} aria-hidden="true" className="py-6 sm:py-12">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:px-6 md:flex-row md:gap-8 lg:px-8">
        <div className="flex flex-shrink-0 flex-col items-center gap-3 md:items-start">
          <Bone className="h-[138px] w-32 rounded-xl sm:h-[170px] sm:w-40" />
          {/* Rows of four 32 px icons, 6 px apart. */}
          <Bone className="w-32 rounded-lg sm:w-40" style={{ height: "max(0px, calc(var(--sk-soc, 1) * 38px - 6px))" }} />
        </div>
        {/* The hero's own margins: title, hosts, chips (22 px rows, 6 apart), the description's lines
            (22.75 px) and its "More", the stats line. */}
        <div className="min-w-0 flex-1">
          <Bone className="mb-1 h-9 w-3/4 rounded-lg sm:h-10" />
          <Bone className="mb-3 h-5 w-1/3 rounded-full [display:var(--sk-d-hosts,block)]" />
          <div className="mb-4 h-[calc(var(--sk-ch-m,1)*28px-6px)] flex-wrap gap-1.5 overflow-hidden md:h-[calc(var(--sk-ch-d,1)*28px-6px)] [display:var(--sk-d-chips,flex)]">
            {Array.from({ length: 6 }).map((_, i) => (
              <Bone key={i} className="h-[22px] w-16 rounded-full" />
            ))}
          </div>
          <div className="mb-4 max-w-2xl">
            <div className="flex h-[calc(var(--sk-dl-m,2)*22.75px)] flex-col justify-around overflow-hidden md:h-[calc(var(--sk-dl-d,2)*22.75px)]">
              <Bone className="h-3.5 w-full rounded-full" />
              <Bone className="h-3.5 w-4/5 rounded-full" />
            </div>
            {/* The description's "More" (the hero's own first-paint guess, per breakpoint). */}
            <Bone className="mt-1 h-4 w-12 rounded-full [display:var(--sk-more-m,none)] md:[display:var(--sk-more-d,none)]" />
          </div>
          <div className="-mt-1 mb-2 h-[30px] items-center gap-x-5 [display:var(--sk-d-stats,flex)]">
            <Bone className="h-6 w-40 rounded" />
            <Bone className="h-6 w-24 rounded" />
          </div>
        </div>
        <div className="flex flex-shrink-0 flex-col gap-3">
          <Bone className="h-[86px] w-full rounded-xl md:w-56 [display:var(--sk-d-podium,block)]" />
          <Bone className="h-12 w-full rounded-lg md:h-9 md:w-56" />
        </div>
      </div>
    </div>
  );
}

/** A show's event banner (`PanelWidget`): one slim card under the hero. */
export function PanelSkeleton() {
  return (
    <div {...skeletonId("panel")} aria-hidden="true" className="border-t border-gray-200 dark:border-white/10">
      <div className={`${SECTION_CONTAINER} py-4 sm:py-6`}>
        <Bone className="h-[188px] w-full rounded-2xl sm:h-[106px]" />
      </div>
    </div>
  );
}

/** The leaderboard's body: the phone header's Nominate button, the Frontrunners podium card, the
 *  search / filter / sort buttons, then twelve rows (cards below 768 px, every one the same height;
 *  a table with its header row from 768 px), the Show more pill and the Nominate link. */
export function LeaderboardBodySkeleton() {
  return (
    <div>
      <Bone className="mb-6 h-9 w-40 rounded-lg sm:hidden" />
      <Bone className="mb-6 h-[238px] w-full rounded-xl sm:h-[292px]" />
      <div className="mb-4 flex gap-1.5">
        {Array.from({ length: 3 }).map((_, i) => (
          <Bone key={i} className="h-[34px] w-[34px] rounded-lg" />
        ))}
      </div>
      <div className="space-y-2 md:space-y-0 md:overflow-hidden md:rounded-xl md:border md:border-gray-200 dark:md:border-white/10">
        <div className="hidden h-[41px] items-center gap-6 border-b border-gray-200 px-5 dark:border-white/10 md:flex">
          {[16, 72, 48, 48, 96].map((w, i) => (
            <Bone key={i} className="h-3 rounded-full" style={{ width: w }} />
          ))}
        </div>
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="flex h-[83px] items-center gap-3 rounded-xl border border-gray-200 px-3 dark:border-white/10 md:h-[76px] md:rounded-none md:border-0 md:border-b md:px-5"
          >
            <Bone className="h-6 w-6 shrink-0 rounded-full" />
            <Bone className="h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Bone className="h-3.5 w-2/5 rounded-full" />
              <Bone className="h-3 w-1/4 rounded-full" />
            </div>
            <Bone className="hidden h-6 w-24 rounded-full lg:block" />
            <Bone className="hidden h-6 w-28 rounded-full lg:block" />
            <Bone className="h-8 w-20 shrink-0 rounded-lg lg:w-24" />
          </div>
        ))}
      </div>
      <Bone className="mx-auto mt-4 h-[38px] w-28 rounded-full" />
      <Bone className="mx-auto mt-4 h-5 w-36 rounded-full" />
    </div>
  );
}

/** The Featured Episode's body: the episode's hero (artwork beside the title, meta, waveform and
 *  buttons; stacked below 768 px), then the breakdown at a glance (chapters beside the cards, stacked
 *  below 768 px). The registry clips it to the show's own height (`--sk-sp-m/-d`, the skeleton fit). */
export function SpotlightBodySkeleton() {
  return (
    <div>
      <div className="h-[449px] overflow-hidden md:h-[239px]">
        <div className="flex flex-col gap-6 sm:flex-row">
          <Bone className="aspect-square w-full max-w-[200px] shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-4">
            <Bone className="h-8 w-2/3 rounded-lg" />
            <Bone className="h-4 w-48 rounded-full" />
            <Bone className="h-[76px] w-full rounded-xl" />
            <div className="flex gap-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Bone key={i} className="h-9 w-9 rounded-lg" />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-8 h-[616px] overflow-hidden md:h-[304px]">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_288px]">
          <div className="space-y-4">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Bone className="h-5 w-14 shrink-0 rounded" />
                <Bone className="h-4 rounded-full" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
              </div>
            ))}
          </div>
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Bone key={i} className="h-[100px] rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Latest Episodes' body: the cards (each its artwork square and 144 px of text, 16 px apart; 1 / 2 / 3
 *  columns) and "Show more". Its height is the show's rows of cards (`--sk-er-m/-s/-d`) and the rest
 *  (`--sk-ex-m/-d`: "Show more" and the header's difference), from the skeleton fit; a container query
 *  gives the squares' size at any width. Without a fit: six cards and "Show more". */
export function EpisodesBodySkeleton() {
  return (
    <div className="[container-type:inline-size]">
      <div className="h-[calc(var(--sk-er-m,6)*(100cqw+160px)-16px+var(--sk-ex-m,70px))] overflow-hidden sm:h-[calc(var(--sk-er-s,3)*((100cqw-16px)/2+160px)-16px+var(--sk-ex-d,88px))] lg:h-[calc(var(--sk-er-d,2)*((100cqw-32px)/3+160px)-16px+var(--sk-ex-d,88px))]">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i}>
              <Bone className="aspect-square w-full rounded-b-none rounded-t-xl" />
              <div className="h-[144px] space-y-2.5 rounded-b-xl border border-t-0 border-[#342249]/10 p-4 dark:border-white/10">
                <Bone className="h-4 w-4/5 rounded-full" />
                <Bone className="h-4 w-3/5 rounded-full" />
                <Bone className="h-3 w-2/5 rounded-full" />
                <Bone className="h-3 w-1/2 rounded-full" />
              </div>
            </div>
          ))}
        </div>
        <Bone className="mx-auto mt-10 h-[38px] w-28 rounded-full" />
      </div>
    </div>
  );
}

/** "You Might Also Like" (shows with picked pods, JRE's two): the gold divider, the heading, a
 *  row of pod cards. The region's total matches the cards' fixed 170 px (`SimilarPods`). */
export function SimilarPodsSkeleton({ style }: { style?: React.CSSProperties }) {
  return (
    <div {...skeletonId("similar")} style={style} aria-hidden="true">
      <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2 to-transparent opacity-80 dark:opacity-50" />
      <div className={`${SECTION_CONTAINER} py-6 sm:py-10`}>
        <div className="mb-6 space-y-2.5">
          <Bone className="h-7 w-64 max-w-[70vw] rounded-lg" />
          <Bone className="h-4 w-80 max-w-[80vw] rounded-full" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <Bone key={i} className="h-[180px] rounded-xl sm:h-[185px]" />
          ))}
        </div>
      </div>
    </div>
  );
}
