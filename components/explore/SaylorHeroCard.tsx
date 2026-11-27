"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { useSaylorSpotlight } from "@/hooks/useSaylorSpotlight";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { imageUrlOr } from "@/lib/images/renderable";

import Image from "next/image";
// ─── Constants ────────────────────────────────────────────────────────────────

const GUEST_URL = "/podcasts/the-joe-rogan-experience-684639a4/guests/saylor";

// ─── Animated counter ─────────────────────────────────────────────────────────

function AnimatedCount({ target }: { target: number }) {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (target <= 0) return;
    const start = prevRef.current;
    const diff = target - start;
    const duration = 1200;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      setDisplay(Math.round(start + diff * eased));
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target]);

  return <>{display.toLocaleString()}</>;
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function HeroSkeleton() {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.02] dark:backdrop-blur-sm overflow-hidden">
      <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/40 to-transparent" />
      <div className="px-6 sm:px-8 py-7 sm:py-9 animate-pulse">
        <div className="h-3 w-40 rounded bg-gray-200 dark:bg-dld-white/10 mb-6" />
        <div className="flex flex-col md:flex-row items-center md:items-start gap-7 md:gap-10">
          <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
            <div className="w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] rounded-full bg-gray-200 dark:bg-dld-white/10" />
            <div className="w-5 h-5 rounded bg-gray-200 dark:bg-dld-white/10" />
            <div className="w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] rounded-2xl bg-gray-200 dark:bg-dld-white/10" />
          </div>
          <div className="flex-1 space-y-3 w-full">
            <div className="h-7 w-3/4 rounded bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-4 w-2/3 rounded bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-10 w-44 rounded-lg bg-gray-200 dark:bg-dld-white/10 mt-5" />
          </div>
        </div>
      </div>
    </div>
  );
}

// Nothing to subscribe to: the value only differs between the server (and hydration) and the client.
const subscribeNever = () => () => {};

// ─── Main Component ───────────────────────────────────────────────────────────

export function SaylorHeroCard() {
  const { nomination, isLoading } = useSaylorSpotlight();
  // mounted guard: keeps SSR and first-client render identical (both show
  // skeleton) to avoid SWR-driven hydration mismatches.
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);

  // Track image-load failures so a broken/stale src (e.g. expired Twitter CDN
  // URL coming back from reserved_profiles) falls through to the initials
  // fallback instead of leaking visible alt text.
  const [speakerImgBroken, setSpeakerImgBroken] = useState(false);
  const [podImgBroken, setPodImgBroken] = useState(false);

  if (!mounted || isLoading) return <HeroSkeleton />;

  const nominee = nomination?.nominee;
  const podcast = nomination?.podcast;
  const votesCount = nomination?.votes_count ?? 0;
  // Display floor of 1 — the spotlight implies at least one person nominated him.
  // Local dev DBs often have 0 signatures; prod will show the real (much higher) number.
  const displayVotes = Math.max(votesCount, 1);

  const speakerImage = nominee?.image_url ? imageUrlOr(nominee.image_url) : undefined;
  const podImage = podcast?.image_url ? imageUrlOr(podcast.image_url) : undefined;
  const showSpeakerImg = !!speakerImage && !speakerImgBroken;
  const showPodImg = !!podImage && !podImgBroken;

  const speakerName =
    nominee?.first_name && nominee?.last_name
      ? `${nominee.first_name} ${nominee.last_name}`
      : nominee?.first_name || "Michael Saylor";

  const podcastName = podcast?.name || "The Joe Rogan Experience";

  // First three sentences of "The Case for This Conversation" on the Saylor
  // nomination page (/podcasts/the-joe-rogan-experience-684639a4/guests/saylor).
  // Hardcoded here so the spotlight body matches the nom page's pitch without
  // an extra fetch. Key facts ($59B vault, 780,897 BTC) are emphasized.
  const caseForConversation = (
    <>
      <strong className="text-gray-700 dark:text-gray-300 font-semibold">Michael Saylor</strong>{" "}
      has mass-converted a publicly traded company into a{" "}
      <strong className="text-gray-700 dark:text-gray-300 font-semibold">$59 billion Bitcoin vault</strong>.{" "}
      <strong className="text-gray-700 dark:text-gray-300 font-semibold">Strategy</strong>{" "}
      now holds{" "}
      <strong className="text-gray-700 dark:text-gray-300 font-semibold">780,897 BTC</strong>
      {" "}— 3.7% of all Bitcoin that will ever exist. He&apos;s never sold a single coin.
    </>
  );

  return (
    <div className="mb-10">
      {/* Eyebrow (matches HowItWorks "How it works" pattern, but in gold) */}
      <div className="text-center mb-4">
        <div className="font-mono text-[10px] font-bold text-dld-goldInk uppercase tracking-[1.5px]">
          Featured Nomination
        </div>
      </div>

      <Link
        href={GUEST_URL}
        className="block group focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0e0b16] rounded-xl"
      >
        <div className="relative rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.02] dark:backdrop-blur-sm shadow-sm dark:shadow-none hover:border-dld-violet/25 hover:shadow-md dark:hover:shadow-none transition-all duration-300 overflow-hidden">
          {/* Racing line — gold "live competition" signal, same as Frontrunners box */}
          <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent animate-pulse" />

          <div className="px-6 sm:px-8 py-7 sm:py-9">
            <div className="flex flex-col md:flex-row items-center md:items-start gap-7 md:gap-10">

              {/* ── LEFT — Speaker → Podcast pairing ── */}
              <div className="flex items-center gap-3 sm:gap-4 flex-shrink-0">
                {/* Saylor — gold ring (custom large) */}
                <div className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0 shadow-md shadow-dld-gold2/15 group-hover:shadow-lg group-hover:shadow-dld-gold2/25 transition-shadow duration-300">
                  <div className="w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] rounded-full overflow-hidden bg-white dark:bg-gray-950 p-[2px]">
                    {showSpeakerImg ? (
                      <Image
                        src={speakerImage}
                        alt={speakerName}
                        width={112}
                        height={112}
                        sizes="(min-width: 640px) 112px, 96px"
                        onError={() => setSpeakerImgBroken(true)}
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
                        <span className="text-2xl font-bold text-dld-goldInk">MS</span>
                      </div>
                    )}
                  </div>
                </div>

                <BlinkerArrow size="md" duration={4000} />

                {/* JRE — purple border (custom large) */}
                <div
                  className="rounded-2xl p-[2px] flex-shrink-0 shadow-md shadow-dld-violet/15 group-hover:shadow-lg group-hover:shadow-dld-violet/25 transition-shadow duration-300"
                  style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                >
                  <div className="w-[96px] h-[96px] sm:w-[112px] sm:h-[112px] rounded-[14px] overflow-hidden bg-white dark:bg-[#0e0b16] p-[2px]">
                    {showPodImg ? (
                      <Image
                        src={podImage}
                        alt={podcastName}
                        width={112}
                        height={112}
                        sizes="(min-width: 640px) 112px, 96px"
                        onError={() => setPodImgBroken(true)}
                        className="w-full h-full object-cover rounded-xl"
                      />
                    ) : (
                      <div className="w-full h-full rounded-xl bg-gradient-to-br from-dld-violet/20 to-dld-violet/5 flex items-center justify-center">
                        <span className="text-2xl font-bold text-dld-violet">JRE</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ── RIGHT — Title, subtitle, stats, CTA ── */}
              <div className="flex-1 min-w-0 text-center md:text-left">
                {/* Title — speaker gets gold gradient, podcast gets purple gradient (matches GlobalActivityTicker podcast name style) */}
                <h2 className="font-author font-bold text-2xl sm:text-3xl leading-tight tracking-tight">
                  <span className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">
                    {speakerName}
                  </span>{" "}
                  <span className="text-gray-500 dark:text-gray-500 font-normal">on</span>{" "}
                  <span
                    className="bg-clip-text text-transparent"
                    style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                  >
                    {podcastName}
                  </span>
                </h2>

                {/* Subtitle / bio */}
                <p className="font-dm-sans text-sm sm:text-[15px] text-gray-500 dark:text-gray-400 mt-2 leading-relaxed max-w-2xl mx-auto md:mx-0">
                  {caseForConversation}
                </p>

                {/* Stats row */}
                <div className="mt-5 flex items-center justify-center md:justify-start gap-4 flex-wrap">
                  {/* Vote count chip — floor at 1 so we never show "0 votes" (someone nominated him) */}
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-br from-dld-gold1/15 via-dld-gold2/10 to-dld-gold3/15 border border-dld-gold2/30">
                    <Trophy className="w-3.5 h-3.5 text-dld-goldInk" />
                    <span className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                      <AnimatedCount target={displayVotes} />
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {displayVotes === 1 ? "vote" : "votes"}
                    </span>
                  </div>

                </div>

                {/* CTA — main action: open the nomination page */}
                <div className="mt-5">
                  <span className="inline-flex items-center px-5 py-2.5 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 group-hover:shadow-md group-hover:shadow-dld-violet/20 group-active:scale-95">
                    View nomination
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Link>
    </div>
  );
}

export default SaylorHeroCard;
