import { Bone, TextBone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { SECTION_NAV_BODY, SectionNavFrame } from "@/app/_shared/sections/sectionNav/SectionNav";
import { SaylorCardSkeleton } from "@/app/_shared/sections/saylor/SaylorCard";
import { cn } from "@/utils/utils";
import { HeroPodiumSkeleton, HeroStatsLineSkeleton, PledgeLineSkeleton } from "./hero/SpeakerHero";
import { BoxBone, LinesBone } from "./skeletonBones";
import { FanHeroSkeleton, FanNavSkeleton } from "./fan/FanSkeletons";

/**
 * THE PAGE'S REGION SKELETONS — each the final size of the region that replaces it, for both
 * views. The static frame cannot know the view or the profile, so each fallback holds the speaker's
 * shape (shown by default) and the fan's, and the skeleton fit (`_lib/skeletonFit.ts`, CSS
 * variables on `[data-profile-page]`) picks the view and sizes the pieces that vary: the social
 * rows, the name's and the bio's lines, the hosts line, the chips, the podium, the pledge line,
 * the Saylor card. A skeleton root carries `data-skeleton="<id>"`, its region
 * `data-skeleton-target="<id>"`. The speaker's section skeletons are the registry's
 * (`_lib/sectionRegistry.tsx`), the fan's `fan/FanSkeletons.tsx`.
 */

/** Shown for the speaker view (the default), hidden for a fan. */
export const SPEAKER_ONLY = { display: "var(--sk-d-speaker,block)" } as const;

/** The speaker section nav (its bar, Back, pills, star and share), or the fan view's Back row. */
export function NavSkeleton() {
  return (
    <>
      <div style={{ display: "var(--sk-d-speaker,contents)" }}>
        <SectionNavFrame backHref="/speakers" backLabel="Back to Speakers">
          <div {...skeletonId("nav")} aria-hidden="true" className={SECTION_NAV_BODY}>
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
              {[76, 68, 60, 72, 56, 60].map((w, i) => (
                <Bone key={i} className="h-[28px] shrink-0 rounded-lg" style={{ width: w }} />
              ))}
            </div>
            <div className="mx-1 h-4 w-px shrink-0 bg-gray-300 dark:bg-dld-violet/20" />
            <Bone className="m-1.5 h-4 w-4 shrink-0 rounded" />
            <Bone className="m-1.5 h-4 w-4 shrink-0 rounded" />
          </div>
        </SectionNavFrame>
      </div>
      <FanNavSkeleton />
    </>
  );
}

/** Up to six social buttons; the first one the fit hides (`--sk-so<n>: none`) hides the rest. */
function SocialBones({ n = 1 }: { n?: number }) {
  return (
    <div style={{ display: `var(--sk-so${n},contents)` }}>
      <Bone className="h-8 w-8 rounded-lg" />
      {n < 6 && <SocialBones n={n + 1} />}
    </div>
  );
}

const CHIP = "inline-block border border-transparent px-2 py-0.5 text-xs";

/** The speaker hero, piece by piece in `SpeakerHero`'s own layout classes; the fit sizes each
 *  piece that varies. Then the fan hero. */
export function HeroSkeleton() {
  return (
    <>
      <div {...skeletonId("hero")} aria-hidden="true" className="relative overflow-hidden py-6 sm:py-12" style={SPEAKER_ONLY}>
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:gap-8">
            <div className="flex shrink-0 flex-col items-center gap-3 md:items-start">
              {/* An inline-block ring, as the hero's: its line box adds the same few pixels below. */}
              <div className="relative">
                <span className="relative inline-block size-36 rounded-full sm:size-44">
                  <Bone className="absolute inset-0 rounded-full" />
                </span>
              </div>
              <div className="flex w-full max-w-[176px] flex-wrap items-center justify-center gap-1.5">
                <SocialBones />
                <Bone className="h-8 w-8 rounded-lg" />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="font-author text-4xl font-bold leading-tight sm:text-5xl">
                <LinesBone v="--sk-nm" className="md:[--sk-nm:var(--sk-nd,1)]" />
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-sm" style={{ display: "var(--sk-d-hosts,flex)" }}>
                <Bone className="h-3.5 w-3.5 rounded" />
                <TextBone text="Hosts The Podcast Name" />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-1.5" style={{ display: "var(--sk-d-chips,flex)" }}>
                {["Technology", "Business", "Finance"].map((label) => (
                  <BoxBone key={label} className={CHIP} text={label} radius="rounded-full" />
                ))}
                {/* A second row of chips on a phone (the fit guesses the wrap). */}
                <div className="w-full md:[--sk-ch2:none]" style={{ display: "var(--sk-ch2,none)" }}>
                  <BoxBone className={CHIP} text="Bitcoin" radius="rounded-full" />
                </div>
              </div>
              <div className="mt-4 max-w-2xl">
                <div className="text-sm leading-relaxed">
                  <LinesBone v="--sk-bm" d={3} bar="w-full" className="md:[--sk-bm:var(--sk-bd,3)]" />
                </div>
                <div className="mt-1 items-center text-xs" style={{ display: "var(--sk-more,none)" }}>
                  <TextBone text="More" />
                </div>
                <div style={{ display: "var(--sk-d-stats,block)" }}>
                  <HeroStatsLineSkeleton />
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-3">
              <HeroPodiumSkeleton />
              <Bone className="h-12 w-full rounded-lg md:h-9 md:w-48" />
            </div>
          </div>

          <PledgeLineSkeleton />

          <div className="mt-8" style={{ display: "var(--sk-saylor,none)" }}>
            <SaylorCardSkeleton />
          </div>
        </div>
      </div>
      <FanHeroSkeleton />
    </>
  );
}

/** "Find more speakers", after the speaker's sections: its own card and text, invisible. */
export function FindMoreSpeakersSkeleton() {
  return (
    <div className={cn(SECTION_FRAME, "w-full")} aria-hidden="true">
      <div className={SECTION_CONTAINER}>
        <div className="rounded-xl border border-gray-200 p-6 text-center dark:border-dld-white/10 sm:p-8">
          <p className="font-author text-2xl font-bold">
            <TextBone text="Find more speakers shaping the next conversation" />
          </p>
          <p className="mx-auto mt-2 max-w-2xl text-sm">
            <TextBone text="Explore live guest demand signals from the wider dLogos community." />
          </p>
          <BoxBone className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium" text="Explore Speakers ->" />
        </div>
      </div>
    </div>
  );
}
