import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { Trophy } from "lucide-react";
import { SiteLink } from "../../primitives/SiteLink";
import { BlinkerArrow } from "../../primitives/BlinkerArrow";
import { Bone } from "../../primitives/SectionSkeleton";
import type { SaylorSpotlight } from "./load";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * The featured-nomination card (Saylor on JRE) — server copy of
 * `components/explore/SaylorHeroCard.tsx` (same markup and classes), from the
 * reads its `/api/v2/explore/spotlight` fetch makes (`./load.ts`). The Pages
 * route mounts it on the JRE podcast page and on Saylor's speaker profile; so
 * do the App Router twins, each passing its spotlight read.
 *
 * Two deliberate differences: the vote count is rendered at its value (the
 * original counts up from 0 after mount), and the link goes to the nominee's
 * canonical profile slug (the original's hardcoded `/guests/saylor` is a handle
 * URL the Pages route redirects and the slug-keyed App Router route would 404).
 */

const SPEAKER_FALLBACK = "Michael Saylor";

export function SaylorCard({ spotlight, podcast }: { spotlight: SaylorSpotlight; podcast: { slug: string; name: string; image_url?: string | null } }) {
  const { votes, nominee } = spotlight;
  // An unknown count (its read failed) keeps the pill's space and shows no number.
  const displayVotes = votes === null ? null : Math.max(votes, 1);
  const speakerName = nominee?.first_name && nominee?.last_name ? `${nominee.first_name} ${nominee.last_name}` : nominee?.first_name || SPEAKER_FALLBACK;
  const speakerImage = nominee?.image_url ? imageUrlOr(nominee.image_url, "") : "";
  const podImage = podcast.image_url ?? "";
  const href = `/podcasts/${podcast.slug}/guests/${nominee?.slug ?? "saylor"}`;

  return (
    <div className="mb-10">
      <div className="text-center mb-4">
        <div className="font-mono text-[10px] font-bold text-dld-goldInk uppercase tracking-[1.5px]">Featured Nomination</div>
      </div>

      <SiteLink
        href={href}
        className="block group focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0e0b16] rounded-xl"
      >
        <div className="relative rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.02] dark:backdrop-blur-sm shadow-sm dark:shadow-none hover:border-dld-violet/25 hover:shadow-md dark:hover:shadow-none transition-all duration-300 overflow-hidden">
          <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent animate-pulse" />
          <div className="px-6 sm:px-8 py-7 sm:py-9">
            <div className="flex flex-col md:flex-row items-center md:items-start gap-7 md:gap-10">
              <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
                <div className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0 shadow-md shadow-dld-gold2/15 group-hover:shadow-lg group-hover:shadow-dld-gold2/25 transition-shadow duration-300">
                  <div className="relative w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] rounded-full overflow-hidden bg-white dark:bg-gray-950 p-[2px]">
                    <div className="person-initials w-full h-full rounded-full flex items-center justify-center">
                      <span className="text-2xl font-bold">MS</span>
                    </div>
                    {speakerImage && (
                      <AvatarPhoto
                        src={speakerImage}
                        alt=""
                        width={112}
                        height={112}
                        sizes="(min-width: 640px) 112px, 96px"
                        className="absolute inset-[2px] w-[calc(100%-4px)] h-[calc(100%-4px)] object-cover rounded-full"
                      />
                    )}
                  </div>
                </div>

                <BlinkerArrow size="md" duration={4000} />

                <div
                  className="rounded-2xl p-[2px] flex-shrink-0 shadow-md shadow-dld-violet/15 group-hover:shadow-lg group-hover:shadow-dld-violet/25 transition-shadow duration-300"
                  style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                >
                  <div className="relative w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] rounded-[14px] overflow-hidden bg-white dark:bg-[#0e0b16] p-[2px]">
                    <div className="w-full h-full rounded-xl bg-gradient-to-br from-dld-violet/20 to-dld-violet/5 flex items-center justify-center">
                      <span className="text-2xl font-bold text-dld-violet">JRE</span>
                    </div>
                    {podImage && (
                      <AvatarPhoto
                        src={podImage}
                        alt=""
                        width={112}
                        height={112}
                        sizes="(min-width: 640px) 112px, 96px"
                        className="absolute inset-[2px] w-[calc(100%-4px)] h-[calc(100%-4px)] object-cover rounded-xl"
                      />
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 min-w-0 text-center md:text-left">
                <h2 className="font-author font-bold text-2xl sm:text-3xl leading-tight tracking-tight">
                  <span className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">{speakerName}</span>{" "}
                  <span className="text-gray-500 dark:text-gray-500 font-normal">on</span>{" "}
                  <span className="bg-clip-text text-transparent" style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                    {podcast.name}
                  </span>
                </h2>
                <p className="font-dm-sans text-sm sm:text-[15px] text-gray-500 dark:text-gray-400 mt-2 leading-relaxed max-w-2xl mx-auto md:mx-0">
                  <strong className="text-gray-700 dark:text-gray-300 font-semibold">Michael Saylor</strong> has mass-converted a publicly traded
                  company into a <strong className="text-gray-700 dark:text-gray-300 font-semibold">$59 billion Bitcoin vault</strong>.{" "}
                  <strong className="text-gray-700 dark:text-gray-300 font-semibold">Strategy</strong> now holds{" "}
                  <strong className="text-gray-700 dark:text-gray-300 font-semibold">780,897 BTC</strong> — 3.7% of all Bitcoin that will ever exist.
                  He&apos;s never sold a single coin.
                </p>
                <div className="mt-5 flex items-center justify-center md:justify-start gap-4 flex-wrap">
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-br from-dld-gold1/15 via-dld-gold2/10 to-dld-gold3/15 border border-dld-gold2/30 ${displayVotes === null ? "invisible" : ""}`}
                    aria-hidden={displayVotes === null ? true : undefined}
                  >
                    <Trophy className="w-3.5 h-3.5 text-dld-goldInk" />
                    <span className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">{displayVotes === null ? "—" : displayVotes.toLocaleString()}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{displayVotes === 1 ? "vote" : "votes"}</span>
                  </div>
                </div>
                <div className="mt-5">
                  <span className="inline-flex items-center px-5 py-2.5 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 group-hover:shadow-md group-hover:shadow-dld-violet/20 group-active:scale-95">
                    View nomination
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SiteLink>
    </div>
  );
}

/** `SaylorHeroCard`'s own skeleton, in the card's frame. */
export function SaylorCardSkeleton() {
  return (
    <div className="mb-10" aria-hidden>
      <div className="text-center mb-4">
        <div className="font-mono text-[10px] font-bold text-dld-goldInk uppercase tracking-[1.5px]">Featured Nomination</div>
      </div>
      <div className="rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.02] overflow-hidden">
        <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/40 to-transparent" />
        <div className="px-6 sm:px-8 py-7 sm:py-9">
          <div className="flex flex-col md:flex-row items-center md:items-start gap-7 md:gap-10">
            <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
              {/* Each mark is its 96 / 112 px art inside a 2 px ring; the arrow is two overlapping chevrons. */}
              <Bone className="w-[100px] h-[100px] sm:w-[116px] sm:h-[116px] rounded-full" />
              <Bone className="w-8 h-6 rounded" />
              <Bone className="w-[100px] h-[100px] sm:w-[116px] sm:h-[116px] rounded-2xl" />
            </div>
            {/* The card's own text column, invisible over bones, so the skeleton has the card's height at every width. */}
            <div className="flex-1 min-w-0 w-full text-center md:text-left">
              <div className="relative font-author font-bold text-2xl sm:text-3xl leading-tight tracking-tight">
                <Bone className="absolute inset-0 rounded" />
                <span className="invisible">{SPEAKER_FALLBACK} on The Joe Rogan Experience</span>
              </div>
              <div className="relative font-dm-sans text-sm sm:text-[15px] mt-2 leading-relaxed max-w-2xl mx-auto md:mx-0">
                <Bone className="absolute inset-0 rounded" />
                <span className="invisible">
                  <strong className="font-semibold">Michael Saylor</strong> has mass-converted a publicly traded company into a{" "}
                  <strong className="font-semibold">$59 billion Bitcoin vault</strong>. <strong className="font-semibold">Strategy</strong> now holds{" "}
                  <strong className="font-semibold">780,897 BTC</strong> — 3.7% of all Bitcoin that will ever exist. He&apos;s never sold a single coin.
                </span>
              </div>
              <div className="mt-5 flex items-center justify-center md:justify-start gap-4 flex-wrap">
                <div className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-transparent">
                  <Bone className="absolute inset-0 rounded-full" />
                  <Trophy className="invisible w-3.5 h-3.5" />
                  <span className="invisible text-sm font-bold tabular-nums">1,234</span>
                  <span className="invisible text-xs">votes</span>
                </div>
              </div>
              <div className="mt-5">
                <span className="relative inline-flex items-center px-5 py-2.5 text-sm font-medium font-author">
                  <Bone className="absolute inset-0 rounded-lg" />
                  <span className="invisible">View nomination</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
