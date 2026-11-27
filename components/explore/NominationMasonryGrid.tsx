"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import { HottestNomination } from "@/hooks/useHottestNominees";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { Button } from "@/components/ui/atoms/button/Button";
import { cn, generateDisplayName, generateGuestPath, initialsFromName } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

// ─── Nomination Card ────────────────────────────────────────────────────────

function NominationCard({
  nomination,
  index,
}: {
  nomination: HottestNomination;
  index: number;
}) {
  const router = useRouter();
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  const prefetched = React.useRef(false);

  const nominee = nomination.nominee;
  const podcast = nomination.podcast;
  const displayName = generateDisplayName(
    nominee
      ? { first_name: nominee.first_name ?? undefined, last_name: nominee.last_name ?? undefined, x_handle: nomination.x_handle ?? undefined }
      : { x_handle: nomination.x_handle ?? undefined }
  );
  const firstName = nominee?.first_name || displayName.split(" ")[0];
  const podcastName = podcast?.name || "Podcast";
  const guestUrl = (podcast?.slug && generateGuestPath(podcast.slug, { slug: nominee?.slug ?? null, x_handle: nomination.x_handle })) || "#";

  const speakerImg = nominee?.image_url ? imageUrlOr(nominee.image_url) : null;
  const podImg = podcast?.image_url
    ? (imageUrlOr(podcast.image_url) ?? "/defaultProfile.jpg")
    : "/defaultProfile.jpg";

  const [speakerImgBroken, setSpeakerImgBroken] = React.useState(false);
  const showSpeakerImg = !!speakerImg && !speakerImgBroken;
  const speakerInitials = initialsFromName(displayName);

  // When the card scrolls into view, fade it in AND prefetch the destination.
  // Mobile has no hover event, so the previous hover-only prefetch never fired on
  // touch devices — every tap paid a cold SSR round-trip. Prefetching once visible
  // warms the JS chunk and the SSR HTML for the next tap.
  React.useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisible(true);
          obs.unobserve(el);
          if (!prefetched.current && guestUrl !== "#") {
            prefetched.current = true;
            const schedule =
              (typeof window !== "undefined" &&
                (window as any).requestIdleCallback) ||
              ((cb: () => void) => setTimeout(cb, 250));
            schedule(() => router.prefetch(guestUrl));
          }
        }
      },
      { threshold: 0.1, rootMargin: "200px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [guestUrl, router]);

  return (
    <div
      ref={wrapperRef}
      className={cn(
        "transition-all duration-500",
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
      )}
    >
      <Link href={guestUrl}>
        <div
          className={cn(
            "relative group rounded-2xl overflow-hidden",
            "bg-white dark:bg-dld-white/[0.03]",
            "border border-gray-200/80 dark:border-dld-white/[0.07]",
            "hover:border-dld-violet/25 dark:hover:border-dld-violet/20",
            "hover:-translate-y-1 hover:shadow-xl hover:shadow-dld-violet/[0.08]",
            "transition-all duration-300 cursor-pointer"
          )}
        >
          <div className="px-5 pt-6 pb-5">
            {/* Speaker >> Pod images */}
            <div className="flex items-center justify-center gap-4 mb-5">
              {/* Speaker — gold ring */}
              <div className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md shadow-black/5 dark:shadow-dld-gold2/10 group-hover:shadow-lg group-hover:shadow-dld-gold2/25 transition-shadow duration-300">
                <div className="w-[72px] h-[72px] rounded-full bg-white dark:bg-gray-950 p-[2px]">
                  {showSpeakerImg ? (
                    <Image
                      src={speakerImg as string}
                      alt={displayName}
                      width={140}
                      height={140}
                      loading="lazy"
                      className="w-full h-full object-cover rounded-full"
                      onError={() => setSpeakerImgBroken(true)}
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
                      <span className="text-lg font-bold text-dld-goldInk">{speakerInitials}</span>
                    </div>
                  )}
                </div>
              </div>

              <BlinkerArrow size="md" duration={4000} />

              {/* Podcast — purple border */}
              <div
                className="rounded-xl p-[2px] shadow-md shadow-black/5 dark:shadow-dld-violet/10 group-hover:shadow-lg group-hover:shadow-dld-violet/25 transition-shadow duration-300"
                style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
              >
                <div className="w-[72px] h-[72px] rounded-[10px] p-[2px] bg-white dark:bg-[#0e0b16]">
                  <Image src={podImg} alt={podcastName} width={140} height={140} loading="lazy" className="w-full h-full object-cover rounded-lg" />
                </div>
              </div>
            </div>

            {/* Speaker name */}
            <h3 className="text-center text-[15px] font-semibold text-gray-900 dark:text-white leading-tight truncate">
              {displayName}
            </h3>

            {/* Podcast name */}
            <p className="text-center text-[11px] text-gray-400 dark:text-gray-500 mt-1 truncate">
              on{" "}
              <span
                className="font-semibold bg-clip-text text-transparent"
                style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
              >
                {podcastName}
              </span>
            </p>

            {/* Vote count */}
            <div className="flex items-baseline justify-center gap-1.5 mt-4">
              <span className="text-2xl font-bold text-gray-900 dark:text-white tabular-nums tracking-tight">
                {nomination.votes_count.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide">
                {nomination.votes_count === 1 ? "vote" : "votes"}
              </span>
            </div>
          </div>
        </div>
      </Link>
    </div>
  );
}

// ─── Skeleton ────────────────────────────────────────────────────────────────

const SkeletonCard: React.FC = () => (
  <div className="rounded-2xl border border-gray-200 dark:border-dld-white/[0.07] bg-white dark:bg-dld-white/[0.03] animate-pulse px-5 pt-6 pb-5 flex flex-col items-center gap-4">
    <div className="flex items-center gap-4">
      <div className="w-[72px] h-[72px] rounded-full bg-gray-200 dark:bg-gray-800" />
      <div className="w-6 h-4 rounded bg-gray-200 dark:bg-gray-800" />
      <div className="w-[72px] h-[72px] rounded-xl bg-gray-200 dark:bg-gray-800" />
    </div>
    <div className="h-4 w-28 rounded bg-gray-200 dark:bg-gray-800" />
    <div className="h-3 w-20 rounded bg-gray-200 dark:bg-gray-800" />
    <div className="h-7 w-16 rounded bg-gray-200 dark:bg-gray-800" />
  </div>
);

const EmptyState: React.FC = () => (
  <div className="col-span-full flex flex-col items-center justify-center py-20 gap-4 text-gray-400 dark:text-gray-600">
    <svg xmlns="http://www.w3.org/2000/svg" className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
    </svg>
    <p className="text-base font-medium">No nominations found</p>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

interface NominationMasonryGridProps {
  nominations: HottestNomination[];
  isLoading: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}

export const NominationMasonryGrid: React.FC<NominationMasonryGridProps> = ({
  nominations,
  isLoading,
  hasMore,
  isLoadingMore,
  onLoadMore,
}) => {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 py-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    );
  }

  if (!nominations.length) return <EmptyState />;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
        {nominations.map((nomination, index) => (
          <NominationCard
            key={`${nomination.x_handle}-${nomination.top_podcast_id}`}
            nomination={nomination}
            index={index}
          />
        ))}
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            onClick={onLoadMore}
            disabled={isLoadingMore}
          >
            {isLoadingMore ? "Loading..." : "Load more nominations"}
          </Button>
        </div>
      )}
    </div>
  );
};

export default NominationMasonryGrid;
