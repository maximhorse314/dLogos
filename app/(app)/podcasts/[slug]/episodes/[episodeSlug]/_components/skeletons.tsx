import type { EpisodeSectionId } from "@/lib/episodes/sections";
import { Bone, TextSkeleton, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { SECTION_NAV_BODY, SectionNavFrame } from "@/app/_shared/sections/sectionNav/SectionNav";
import { RAIL, SHARE_CARD_HEIGHT } from "./Rail";

/**
 * THE PAGE'S SKELETONS — each the final size of the region that replaces it, at 390 and 1440 px,
 * for a rich episode (JRE #2521 Aravind Srinivas: a transcript, the whole breakdown, reviews,
 * comments, follow-ups and more episodes), measured with `npm run check:skeletons`. A skeleton
 * root carries `data-skeleton="<id>"`, its region `data-skeleton-target="<id>"`. Every box is
 * filled with bones to its edge.
 */

/** The section nav: the bar and a Back to podcasts (the show is not known yet), pills, star, share. */
export function NavSkeleton() {
  return (
    <SectionNavFrame backHref="/podcasts" backLabel="Back to podcasts">
      <div {...skeletonId("nav")} aria-hidden="true" className={SECTION_NAV_BODY}>
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
          {[76, 80, 76, 68, 84, 40, 64, 84].map((w, i) => (
            <Bone key={i} className="h-[28px] shrink-0 rounded-lg" style={{ width: w }} />
          ))}
        </div>
        <div className="mx-1 h-4 w-px shrink-0 bg-gray-300 dark:bg-dld-violet/20" />
        <Bone className="m-1.5 h-4 w-4 shrink-0 rounded" />
        <Bone className="m-1.5 h-4 w-4 shrink-0 rounded" />
      </div>
    </SectionNavFrame>
  );
}

/**
 * The hero, line for line: artwork, stats strip and the campaign line (`--sk-d-camp`); the show, the
 * title (`--sk-ttl-m` / `--sk-ttl-d` lines), meta, chips (`--sk-d-chips`), player and actions (`--sk-na`), and the
 * summary block, its top margin included (`--sk-sum-m` / `--sk-sum-d` px), fitted to the episode by
 * `_lib/skeletonFit.ts`. The defaults are the reference episode's.
 */
export function HeroSkeleton() {
  return (
    <div {...skeletonId("hero")} aria-hidden="true" className="bg-gradient-to-b from-dld-violet/[0.06] to-transparent dark:from-dld-violet/[0.08]">
      <div className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6 lg:px-8">
        <div className="grid items-start gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <Bone className="aspect-square w-full rounded-xl" />
            <Bone className="h-5 w-40 rounded-full" />
            {/* The campaign line: two 16.5 px lines in a phone's column and beside the title from `lg`, one between. */}
            <Bone className="h-[33px] w-56 max-w-full rounded-lg sm:h-4 lg:h-[33px] [display:var(--sk-d-camp,none)]" />
          </div>
          <div className="min-w-0">
            <div className="flex h-6 items-center">
              <Bone className="h-4 w-48 rounded-full" />
            </div>
            <Bone className="mt-2 h-[calc(var(--sk-ttl-m,1)*37.5px)] w-full rounded-lg sm:h-[calc(var(--sk-ttl-d,1)*48px)] sm:w-3/4" />
            <Bone className="mt-3 h-5 w-48 rounded-full" />
            <div className="mt-3 h-[22px] gap-1 [display:var(--sk-d-chips,none)]">
              {[64, 80, 72].map((w, i) => (
                <Bone key={i} className="h-[22px] rounded-full" style={{ width: w }} />
              ))}
            </div>
            {/* `--sk-na: 1` (no audio): the player's 46 px note, and two actions in one row on a phone. */}
            <Bone className="mt-6 h-[calc(79px_-_var(--sk-na,0)*33px)] w-full rounded-xl sm:h-[calc(87px_-_var(--sk-na,0)*41px)]" />
            <div className="mt-4 flex h-[calc(88px_-_var(--sk-na,0)*50px)] flex-wrap content-between gap-3 overflow-hidden sm:h-[38px]">
              {[112, 132, 160].map((w, i) => (
                <Bone key={i} className="h-[38px] rounded-full" style={{ width: w }} />
              ))}
            </div>
            <div className="h-[var(--sk-sum-m,361px)] overflow-hidden lg:h-[var(--sk-sum-d,224px)]">
              <Bone className="mb-3 mt-6 h-4 w-52 rounded-full" />
              <TextSkeleton lines={14} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The rail: the rating card and the share card (above the sections below `lg`). */
export function RailSkeleton() {
  return (
    <aside className={RAIL} {...skeletonId("rail")} aria-hidden="true">
      <Bone className="h-[110px] w-full rounded-xl" />
      <Bone className={`${SHARE_CARD_HEIGHT} rounded-xl`} />
    </aside>
  );
}

// ─── The sections ───────────────────────────────────────────────────────────

/** `EpisodeSectionHeader`'s title (and subtitle) with its bottom margin. */
function HeaderBones({ subtitle = false }: { subtitle?: boolean }) {
  return (
    <div className="mb-5 shrink-0 sm:mb-8">
      <Bone className="h-[37px] w-56 rounded-lg sm:h-[45px] sm:w-72" />
      {subtitle && <Bone className="mt-1.5 h-5 w-96 max-w-full rounded-full" />}
    </div>
  );
}

function Cards({ count, className, cardClassName }: { count: number; className: string; cardClassName: string }) {
  return (
    <div className={className}>
      {Array.from({ length: count }).map((_, i) => (
        <Bone key={i} className={`rounded-2xl ${cardClassName}`} />
      ))}
    </div>
  );
}

function Rows({ count, avatar }: { count: number; avatar: string }) {
  return (
    <div className="space-y-5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-start gap-3">
          <Bone className={`shrink-0 ${avatar}`} />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className="h-3.5 w-1/3 rounded-full" />
            <Bone className="h-3.5 w-11/12 rounded-full" />
            <Bone className="h-3 w-1/4 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

type SectionSkeleton = { size: string; body: React.ReactNode };

/** Each section's final height (390 px / from 640 px; follow-ups from 1024 px) and the bones that fill
 *  it: the reference episode's, or the episode's own through the fit's `--sk-<key>-m` / `-d` (`HEIGHT_KEY`). */
const SECTION_SKELETONS: Record<Exclude<EpisodeSectionId, "overview">, SectionSkeleton> = {
  takeaways: {
    size: "h-[var(--sk-tk-m,1246px)] sm:h-[var(--sk-tk-d,780px)]",
    body: (
      <>
        <HeaderBones />
        <Cards count={10} className="grid grid-cols-1 gap-3 sm:grid-cols-2" cardClassName="h-[228px]" />
      </>
    ),
  },
  "fact-check": {
    size: "h-[var(--sk-fc-m,2137px)] sm:h-[var(--sk-fc-d,1109px)]",
    body: (
      <>
        <HeaderBones subtitle />
        <Cards count={12} className="grid grid-cols-1 gap-3 sm:grid-cols-2" cardClassName="h-[243px]" />
      </>
    ),
  },
  chapters: {
    size: "h-[var(--sk-ch-m,532px)] sm:h-[var(--sk-ch-d,475px)]",
    body: (
      <>
        <HeaderBones subtitle />
        <div className="space-y-4">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Bone className="h-6 w-14 shrink-0 rounded" />
              <Bone className="h-4 rounded-full" style={{ width: `${45 + ((i * 17) % 40)}%` }} />
            </div>
          ))}
        </div>
      </>
    ),
  },
  transcript: { size: "h-[58px] sm:h-[72px]", body: <HeaderBones /> },
  ask: {
    size: "h-[var(--sk-as-m,299px)] sm:h-[var(--sk-as-d,291px)]",
    body: (
      <>
        <HeaderBones subtitle />
        <Bone className="h-[50px] w-full shrink-0 rounded-xl" />
        <div className="mt-3 flex flex-col items-start gap-2">
          {[300, 340, 280, 320].map((w, i) => (
            <Bone key={i} className="h-[26px] max-w-full rounded-full" style={{ width: w }} />
          ))}
        </div>
      </>
    ),
  },
  reviews: {
    size: "h-[var(--sk-rv-m,179px)] sm:h-[var(--sk-rv-d,194px)]",
    body: (
      <>
        <HeaderBones subtitle />
        <Bone className="min-h-0 w-full flex-1 rounded-2xl" />
      </>
    ),
  },
  discussion: {
    size: "h-[var(--sk-dc-m,564px)] sm:h-[var(--sk-dc-d,579px)]",
    body: (
      <>
        <HeaderBones subtitle />
        <Bone className="mb-5 h-[50px] w-full shrink-0 rounded-xl" />
        <Rows count={12} avatar="h-8 w-8 rounded-full" />
      </>
    ),
  },
  "follow-ups": {
    size: "h-[var(--sk-fu-m,750px)] lg:h-[var(--sk-fu-d,430px)]",
    body: (
      <>
        <div className="mb-5 shrink-0 sm:mb-8">
          <Bone className="h-8 w-72 max-w-full rounded-lg sm:h-10 sm:w-[28rem]" />
          <Bone className="mt-1.5 h-5 w-96 max-w-full rounded-full" />
        </div>
        <Cards count={6} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" cardClassName="h-[160px]" />
      </>
    ),
  },
  "more-episodes": {
    size: "h-[260px] sm:h-[352px]",
    body: (
      <>
        <div className="mb-4 flex shrink-0 items-center justify-between">
          <Bone className="h-7 w-64 max-w-[70%] rounded-lg" />
          <Bone className="h-4 w-14 rounded-full" />
        </div>
        <Cards count={3} className="grid min-h-0 flex-1 grid-cols-3 gap-3" cardClassName="h-full !rounded-xl" />
      </>
    ),
  },
};

/** One section's fallback: its bones, clipped to the section's final height. */
export function SectionFallback({ id }: { id: Exclude<EpisodeSectionId, "overview"> }) {
  const { size, body } = SECTION_SKELETONS[id];
  return (
    <div {...skeletonId(id)} aria-hidden="true" className={`flex flex-col overflow-hidden ${size}`}>
      {body}
    </div>
  );
}
