"use client";

import React, { useState } from "react";
import { useRouter } from "next/router";
import useSWR from "swr";
import { GlassCard } from "@/components/v3";
import { EpisodeSectionHeader } from "./EpisodeSectionHeader";
import { useEpisodePlayer } from "@/components/episode/playerContext";
import { useAuthState } from "@/hooks/useAuthState";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { episodeApiFetch, episodePublicFetch } from "@/hooks/episodeApi";
import { formatMs } from "@/lib/episodes/time";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useShare } from "@/hooks/useShare";
import { Link2, Quote, Share2 } from "lucide-react";
import type { EpisodeTakeaway, EpisodeChapter } from "@/services/episodes";

// X (Twitter) wordmark glyph — matches the prototype's quote-card share row.
function XGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

/**
 * Prototype-style quote card: gold quote mark, the takeaway as a quotable
 * line, tags + a per-card share row (every button routes through useShare).
 */
function TakeawayCard({
  item,
  episode,
  podcast,
}: {
  item: EpisodeTakeaway;
  episode: { id: string; title: string; slug: string };
  podcast: { slug: string; name: string };
}) {
  const { seekTo } = useEpisodePlayer();
  const base =
    (typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz") +
    `/podcasts/${podcast.slug}/episodes/${episode.slug}`;
  // Timestamped takeaways share their moment (?t=) — the og pipeline upgrades it.
  const url =
    item.start_ms !== null ? `${base}?t=${Math.floor(item.start_ms / 1000)}` : base;
  const { share, copied, canNativeShare } = useShare({
    target: {
      kind: "content",
      contentType: "takeaway",
      contentId: episode.id,
      title: episode.title,
      url,
    },
    surface: "episode_takeaways",
    url,
    text: `“${item.text}” — ${episode.title} (${podcast.name})`,
  });
  const btn =
    "rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-dld-violet dark:hover:bg-dld-white/[0.06]";
  return (
    <GlassCard hover={false} className="flex flex-col p-4">
      {/* Top row: gold quote mark + topic tags (timestamp lives in the bottom meta row). */}
      <div className="flex items-start justify-between gap-2">
        <Quote className="h-4 w-4 flex-shrink-0 text-dld-goldInk" />
        {item.tags && item.tags.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {item.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-dld-violet/20 bg-dld-violet/10 px-2 py-0.5 text-[10px] font-medium text-dld-violet"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      <p className="mt-2 flex-1 text-sm leading-snug text-gray-800 dark:text-gray-100">
        &ldquo;{item.text}&rdquo;
      </p>
      <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 dark:border-dld-white/5">
        <div className="flex items-center">
          {item.start_ms !== null && (
            <button
              type="button"
              onClick={() => seekTo(item.start_ms! / 1000)}
              aria-label={`Play from ${formatMs(item.start_ms)}`}
              className="inline-flex items-center gap-1 rounded border border-dld-violet/30 px-1.5 py-0.5 font-mono text-[10px] font-medium text-dld-violet transition-colors hover:bg-dld-violet/10"
            >
              ▶ {formatMs(item.start_ms)}
            </button>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" aria-label="Post on X" onClick={() => share("x")} className={btn}>
            <XGlyph className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={copied ? "Copied" : "Copy link"}
            onClick={() => share("copy_link")}
            className={`${btn} ${copied ? "text-dld-violet" : ""}`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          {canNativeShare && (
            <button type="button" aria-label="Share" onClick={() => share("native")} className={btn}>
              <Share2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </GlassCard>
  );
}

// ---------------------------------------------------------------------------
// Types that mirror the GET /api/v2/episodes/[id]/generate response shape
// ---------------------------------------------------------------------------
interface GenerateStatusJob {
  job_type: string;
  status: string;
  error: string | null;
}

interface GenerateStatusResponse {
  transcript_status: string | null;
  has_breakdown: boolean;
  jobs: GenerateStatusJob[];
}

// A job is "live" (still running or waiting) when any of the returned jobs
// has status queued or running.
function hasLiveJob(data: GenerateStatusResponse | undefined): boolean {
  if (!data) return false;
  return data.jobs.some((j) => j.status === "queued" || j.status === "running");
}

function hasFailed(data: GenerateStatusResponse | undefined): boolean {
  if (!data) return false;
  return (
    !hasLiveJob(data) &&
    data.jobs.some((j) => j.status === "failed") &&
    !data.has_breakdown
  );
}

// ---------------------------------------------------------------------------
// GenerateBreakdownCard — rendered inside EpisodeRightRail
// ---------------------------------------------------------------------------
export interface GenerateBreakdownCardProps {
  episodeId: string;
  hasBreakdown: boolean;
}

export function GenerateBreakdownCard({
  episodeId,
  hasBreakdown,
}: GenerateBreakdownCardProps) {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const [authOpen, setAuthOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [triggered, setTriggered] = useState(false);
  // Generation is admin-only (the POST route enforces it too) — everyone else
  // simply doesn't get the card.
  const { isAdmin: adminControls } = useIsAdmin();
  const isAdmin = userSignedIn && adminControls;

  // Poll GET status while a job is live. We mount this unconditionally so
  // that page reloads mid-brew also pick up the live job.
  //
  // SWR only reinstalls its polling timer when the `refreshInterval` VALUE or
  // reference changes. A single stable function form would stale-close over
  // `triggered` and never re-install after the user clicks Generate. We
  // therefore pass the NUMBER 5000 when `triggered` is true — that changed
  // scalar forces SWR to reinstall polling immediately. When `triggered` is
  // false, the function form keeps mid-brew detection working for page reloads.
  const { data: statusData, mutate: mutateStatus } = useSWR<GenerateStatusResponse>(
    !hasBreakdown ? `/api/v2/episodes/${episodeId}/generate` : null,
    episodePublicFetch,
    {
      refreshInterval: triggered ? 5000 : (latest) => (hasLiveJob(latest) ? 5000 : 0),
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  // When the breakdown lands, replace the route to pull fresh SSR props.
  const prevHasBreakdown = React.useRef(hasBreakdown);
  React.useEffect(() => {
    if (statusData?.has_breakdown && !prevHasBreakdown.current) {
      router.replace(router.asPath);
    }
    prevHasBreakdown.current = hasBreakdown;
  }, [statusData?.has_breakdown, hasBreakdown, router]);

  // On each new status (adjusted during render, not in an effect): a live job (e.g. the user
  // reloaded mid-brew) marks the run as triggered so the SWR interval stays active; a terminal
  // state (breakdown ready or all jobs failed) resets it so polling stops, instead of firing
  // 5-second polls forever.
  const [seenStatus, setSeenStatus] = React.useState(statusData);
  if (statusData !== seenStatus) {
    setSeenStatus(statusData);
    if (hasLiveJob(statusData)) setTriggered(true);
    else if (triggered && (statusData?.has_breakdown || hasFailed(statusData))) setTriggered(false);
  }

  // Nothing to render once the breakdown is ready — and non-admins never see
  // the generate card at all.
  if (hasBreakdown || !isAdmin) return null;

  const isLive = hasLiveJob(statusData);
  const isFailed = hasFailed(statusData);

  async function handleGenerate() {
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    setPosting(true);
    try {
      await episodeApiFetch(`/api/v2/episodes/${episodeId}/generate`, {
        method: "POST",
      });
      setTriggered(true);
      await mutateStatus();
    } catch {
      // If a job is already running, POST returns {queued:true,already:true} —
      // episodeApiFetch unwraps the envelope; errors here are real errors.
      // Show the failed state via re-fetch.
      await mutateStatus();
    } finally {
      setPosting(false);
    }
  }

  return (
    <>
      <GlassCard hover={false} className="p-5 space-y-3">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">
          AI breakdown
        </p>
        <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
          Generate key takeaways and chapters for this episode.
        </p>

        {isLive ? (
          <p className="text-xs text-dld-violet font-medium animate-pulse">
            Brewing — transcripts take a few minutes&hellip;
          </p>
        ) : isFailed ? (
          <>
            <p className="text-xs text-red-500">
              Generation failed — try again later.
            </p>
            <button
              onClick={handleGenerate}
              disabled={posting}
              className="w-full px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium hover:bg-dld-violet/90 disabled:opacity-60 disabled:cursor-wait transition-colors gradient-btn"
            >
              {posting ? "Requesting…" : "Try again"}
            </button>
          </>
        ) : (
          <button
            onClick={handleGenerate}
            disabled={posting}
            className="w-full px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium hover:bg-dld-violet/90 disabled:opacity-60 disabled:cursor-wait transition-colors gradient-btn"
          >
            {posting ? "Requesting…" : "Generate breakdown"}
          </button>
        )}
      </GlassCard>

      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to generate a breakdown"
        description="Create an account or sign in to generate AI takeaways and chapters."
        allowEditEmail
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// EpisodeBreakdownSections — mounted in the left column
// ---------------------------------------------------------------------------
interface EpisodeBreakdownSectionsProps {
  takeaways: EpisodeTakeaway[];
  chapters: EpisodeChapter[];
  /** For per-takeaway share targets (url + attribution); share row hidden without them. */
  episode?: { id: string; title: string; slug: string };
  podcast?: { slug: string; name: string };
}

export function EpisodeBreakdownSections({
  takeaways,
  chapters,
  episode,
  podcast,
}: EpisodeBreakdownSectionsProps) {
  const { seekTo } = useEpisodePlayer();

  if (!takeaways.length && !chapters.length) return null;

  return (
    <>
      {takeaways.length > 0 && (
        <section id="takeaways" className="scroll-mt-28">
          <EpisodeSectionHeader title="Key takeaways">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {takeaways.map((item, idx) =>
                episode && podcast ? (
                  <TakeawayCard key={idx} item={item} episode={episode} podcast={podcast} />
                ) : (
                  <GlassCard key={idx} hover={false} className="flex flex-col p-4">
                    <Quote className="h-4 w-4 text-dld-goldInk" />
                    <p className="mt-2 flex-1 text-sm leading-snug text-gray-800 dark:text-gray-100">
                      &ldquo;{item.text}&rdquo;
                    </p>
                  </GlassCard>
                )
              )}
            </div>
          </EpisodeSectionHeader>
        </section>
      )}

      {chapters.length > 0 && (
        <section id="chapters" className="scroll-mt-28">
          <EpisodeSectionHeader
            title="Chapters"
            subtitle="Jump to a moment"
          >
            <div className="space-y-1">
              {chapters.map((chapter, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 py-2 px-1 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.03] transition-colors group"
                >
                  <button
                    onClick={() => seekTo(chapter.start_ms / 1000)}
                    className="font-mono text-xs text-dld-violet border border-dld-violet/30 rounded px-1.5 py-0.5 hover:bg-dld-violet/10 transition-colors flex-shrink-0"
                    aria-label={`Skip to ${formatMs(chapter.start_ms)}`}
                  >
                    {formatMs(chapter.start_ms)}
                  </button>
                  <span className="text-sm text-gray-800 dark:text-gray-200 leading-snug">
                    {chapter.title}
                  </span>
                </div>
              ))}
            </div>
          </EpisodeSectionHeader>
        </section>
      )}
    </>
  );
}
