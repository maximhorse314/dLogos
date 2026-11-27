import React from "react";

/**
 * Three card placeholders for the "You Might Also Enjoy" section.
 * Mirrors the loaded carousel's Embla layout (`-ml-6` / `pl-6` gutter,
 * responsive flex-basis matching slidesToShow 1/2/3) and the inner
 * VoteCard structure (two avatars + arrow, name lines, vote count,
 * voter row, CTA button) so the transition to loaded state is seamless.
 */
export function RecentVotesSkeleton() {
  return (
    <div className="relative py-4 w-full">
      <div className="overflow-hidden">
        <div className="flex -ml-6">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="min-w-0 shrink-0 grow-0 basis-full sm:basis-1/2 lg:basis-1/3 pl-6"
            >
              <div className="h-[320px] rounded-2xl border border-gray-200/80 dark:border-dld-white/[0.07] bg-white dark:bg-dld-white/[0.03] shadow-sm dark:shadow-none animate-pulse overflow-hidden">
                <div className="px-5 pt-6 pb-5 h-full flex flex-col">
                  {/* Two avatars + arrow */}
                  <div className="flex items-center justify-center gap-4 mb-4">
                    <div className="w-14 h-14 sm:w-[72px] sm:h-[72px] rounded-full bg-gray-200 dark:bg-white/10 flex-shrink-0" />
                    <div className="w-3 h-3 rounded-sm bg-gray-200 dark:bg-white/10 flex-shrink-0" />
                    <div className="w-14 h-14 sm:w-[72px] sm:h-[72px] rounded-xl bg-gray-200 dark:bg-white/10 flex-shrink-0" />
                  </div>

                  {/* Speaker name */}
                  <div className="h-4 w-32 mx-auto bg-gray-200 dark:bg-white/10 rounded mb-2" />
                  {/* Podcast subtitle */}
                  <div className="h-3 w-40 mx-auto bg-gray-200 dark:bg-white/10 rounded" />

                  {/* Vote count */}
                  <div className="flex items-baseline justify-center gap-1.5 mt-4 mb-4">
                    <div className="h-7 w-12 bg-gray-200 dark:bg-white/10 rounded" />
                    <div className="h-3 w-10 bg-gray-200 dark:bg-white/10 rounded" />
                  </div>

                  {/* Voter info row */}
                  <div className="flex items-center justify-center gap-1.5 mb-3">
                    <div className="w-4 h-4 rounded-full bg-gray-200 dark:bg-white/10 flex-shrink-0" />
                    <div className="h-3 w-28 bg-gray-200 dark:bg-white/10 rounded" />
                  </div>

                  {/* CTA button */}
                  <div className="mt-auto h-9 w-full bg-gray-200 dark:bg-white/10 rounded-lg" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
