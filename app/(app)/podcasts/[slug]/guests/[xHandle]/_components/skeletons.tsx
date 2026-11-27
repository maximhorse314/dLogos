import { Bone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { cn } from "@/utils/utils";

/**
 * THE PAGE'S REGION SKELETONS — each the final size of the region that replaces it, at 390 and
 * 1440 px, for typical data (JRE × Saylor: a presenting sponsor, a two-line title, the share
 * carousel, the "Championed by" row; the pledge headline in the vote card), measured with
 * `npm run check:skeletons`. A skeleton root carries `data-skeleton="<id>"`, its region
 * `data-skeleton-target="<id>"`. The section skeletons are the registry's
 * (`_lib/sectionRegistry.tsx`).
 */

/**
 * The hero, part for part, fitted to the nomination by `_lib/skeletonFit.ts`: the presenting sponsor
 * (`--sk-d-hsp`), the title (`--sk-tt-m` / `--sk-tt-d` lines), the chips (`--sk-ch-m` / `--sk-ch-d`
 * rows, `--sk-d-chips`), the "to discuss" chip (`--sk-d-disc`), the share carousel (1200/630,
 * `--sk-d-car`) or the guest » show pairing (`--sk-d-pair`), and "Championed by" (`--sk-d-champ`).
 * The defaults are JRE × Saylor's.
 */
export function HeroSkeleton() {
  return (
    <div {...skeletonId("hero")} aria-hidden="true">
      <div className="mb-6 [display:var(--sk-d-hsp,block)]">
        <Bone className="h-[96px] lg:h-[67px] w-full rounded-2xl" />
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex h-[calc(var(--sk-tt-m,3)*38.16px)] lg:h-[calc(var(--sk-tt-d,2)*56px)] flex-col justify-around">
          <Bone className="h-8 lg:h-12 w-11/12 rounded-xl" />
          <Bone className="h-8 lg:h-12 w-2/3 rounded-xl" />
        </div>
        <div className="h-[calc(var(--sk-ch-m,2)*26px-4px)] lg:h-[calc(var(--sk-ch-d,1)*26px-4px)] flex-wrap gap-1 overflow-hidden [display:var(--sk-d-chips,flex)]">
          {[124, 114, 76, 118].map((w, i) => (
            <Bone key={i} className="h-[22px] rounded-full" style={{ width: w }} />
          ))}
        </div>
        <div className="h-[66.5px] flex-col gap-1.5 pt-0.5 [display:var(--sk-d-disc,none)]">
          <Bone className="h-4 w-24 rounded-full" />
          <Bone className="h-[42px] w-80 max-w-full rounded-xl" />
        </div>
      </div>
      <div className="pt-6 [display:var(--sk-d-car,block)]">
        <Bone className="w-full rounded-2xl" style={{ aspectRatio: "1200 / 630" }} />
      </div>
      <div className="mx-auto h-[208px] max-w-lg pb-6 pt-14 md:h-[240px] [display:var(--sk-d-pair,none)]">
        <div className="flex items-center justify-between">
          <Bone className="h-32 w-32 rounded-full md:h-40 md:w-40" />
          <Bone className="h-32 w-32 rounded-2xl md:h-40 md:w-40" />
        </div>
      </div>
      <div className="mt-4 h-9 items-center gap-3 [display:var(--sk-d-champ,flex)]">
        <Bone className="h-5 w-24 rounded-full" />
        <Bone className="h-7 w-28 rounded-full" />
      </div>
    </div>
  );
}

/** The vote card: headline, the form (rail) or the Vote button (mobile), the backing row, and
 *  the supporters list. */
export function VoteCardSkeleton({ variant }: { variant: "rail" | "mobile" }) {
  const id = variant === "rail" ? "vote-card" : "vote-card-mobile";
  return (
    <div {...skeletonId(id)} aria-hidden="true">
      <div className="overflow-hidden rounded-[24px] bg-[#fdfaf5] ring-1 ring-[#342249]/[0.08] dark:bg-[#171226] dark:ring-white/[0.08]">
        <div className="p-6 sm:p-7">
          {/* The pledge headline (`--sk-vh`: the count headline is 128 px). */}
          <div className="mb-5 flex h-[var(--sk-vh,88px)] flex-col justify-between">
            <Bone className="h-9 w-40 rounded-xl" />
            <Bone className="h-4 w-48 rounded-full" />
            <Bone className="h-2.5 w-full rounded-full" />
          </div>
          {variant === "rail" ? (
            // A signed-in fan's name and address are filled in: one row instead of three fields.
            <div className="flex h-[226px] flex-col justify-between [html[data-auth=in]_&]:h-[160px]">
              <Bone className="h-11 w-full rounded-xl" />
              <Bone className="h-11 w-full rounded-xl" />
              <Bone className="h-16 w-full rounded-xl" />
              <Bone className="h-[42px] w-full rounded-xl" />
            </div>
          ) : (
            <Bone className="h-[42px] w-full rounded-xl" />
          )}
          {/* The Pledge / Boost row (`--sk-d-vb`), then the supporters list: three rows (`--sk-vr`, `--sk-d-vr`). */}
          <div className="mt-3 [display:var(--sk-d-vb,block)]">
            <Bone className="h-10 w-full rounded-xl" />
          </div>
          <div className="mt-7 h-[var(--sk-vr,253px)] overflow-hidden [display:var(--sk-d-vr,block)] border-t border-[#342249]/[0.08] pt-5 dark:border-white/[0.08]">
            <Bone className="h-5 w-40 rounded-full" />
            <div className="mt-3.5 space-y-3.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Bone className="h-10 w-10 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Bone className="h-3.5 w-2/5 rounded-full" />
                    <Bone className="h-3 w-1/4 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
            <Bone className="mt-5 h-5 w-36 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The Champion Hub rail card. */
export function HubCardSkeleton() {
  return (
    <div {...skeletonId("hub-card")} aria-hidden="true">
      <Bone className="h-[235px] w-full rounded-xl" />
    </div>
  );
}

/** The "created on" line (`--sk-d-made`) and the one-line breadcrumb trail. */
export function BreadcrumbsSkeleton() {
  return (
    <div {...skeletonId("breadcrumbs")} aria-hidden="true" className="pt-8 sm:pt-10 flex flex-col gap-2">
      <Bone className="h-5 w-56 rounded-full [display:var(--sk-d-made,block)]" />
      <Bone className="h-5 w-72 max-w-full rounded-full" />
    </div>
  );
}

/**
 * The stats card and the live band (`PulseSection`), in their real frames. Which of the two show is
 * the layout's (`showStats` / `showChiron`: the model's once known, else the defaults), refitted per
 * nomination by `_lib/skeletonFit.ts`: `--sk-d-pulse` (neither), `--sk-d-stats`, `--sk-d-band` (no
 * activity yet) and `--sk-d-psub` (the vote counts under Topics / Questions). A column with
 * `gap-4`, so a hidden part takes no margin.
 */
export function PulseSkeleton({ showStats, showChiron, className }: { showStats: boolean; showChiron: boolean; className?: string }) {
  return (
    <div {...skeletonId("pulse")} aria-hidden="true" className={cn("flex-col gap-4", showStats || showChiron ? "[display:var(--sk-d-pulse,flex)]" : "[display:var(--sk-d-pulse,none)]", className)}>
      <div className={cn("rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden", showStats ? "[display:var(--sk-d-stats,block)]" : "[display:var(--sk-d-stats,none)]")}>
        <div className="grid grid-cols-4 divide-x divide-gray-100 dark:divide-dld-white/5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col items-center px-3 sm:px-5 py-4">
              <Bone className="h-7 sm:h-8 w-10 rounded-md" />
              <Bone className="mt-1 h-[15px] sm:h-4 w-14 rounded-full" />
              {i < 2 && <Bone className="mt-0.5 h-[15px] w-12 rounded-full [display:var(--sk-d-psub,none)]" />}
            </div>
          ))}
        </div>
      </div>
      <div className={cn("min-h-[64px] md:min-h-[66px] items-center gap-2.5 overflow-hidden rounded-[18px] border border-gray-200 px-3.5 dark:border-white/[0.08]", showChiron ? "[display:var(--sk-d-band,flex)]" : "[display:var(--sk-d-band,none)]")}>
        {[150, 180, 140, 170, 160, 190].map((w, i) => (
          <Bone key={i} className="h-10 shrink-0 rounded-full" style={{ width: w }} />
        ))}
      </div>
    </div>
  );
}

/** "You Might Also Enjoy": the carousel's cards (one at 390, three from 1024) over its dots. */
export function RecentVotesSkeleton() {
  return (
    <div {...skeletonId("recent-votes")} aria-hidden="true" className="w-full py-4">
      <div className="grid h-[352px] grid-cols-1 gap-6 overflow-hidden sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Bone key={i} className="h-[352px] rounded-2xl" />
        ))}
      </div>
      <div className="mt-4 flex h-2 justify-center gap-2 sm:mt-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Bone key={i} className="h-2 w-2 rounded-full" />
        ))}
      </div>
    </div>
  );
}
