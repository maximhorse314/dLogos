import React from "react";
import NextLink from "next/link";
import useSWR from "swr";
import { V3SectionHeader, GlassCard } from "@/components/v3";
import { StarRating } from "@/components/episode/StarRating";
import { episodePublicFetch } from "@/hooks/episodeApi";
import { buildMomentPath } from "@/lib/episodes/momentParam";
import { formatMs } from "@/lib/episodes/time";

interface ActivityData {
  favorites: any[];
  ratings: any[];
  notes?: any[];
}

const one = (v: any) => (Array.isArray(v) ? v[0] : v);

/** Unwrap the PostgREST join arrays and drop rows without a resolvable episode. */
function normalize(rows: any[]): any[] {
  return rows
    .map((r) => ({ ...r, episode: one(r.episode) }))
    .filter((r) => r.episode)
    .map((r) => ({ ...r, episode: { ...r.episode, podcast: one(r.episode.podcast) } }))
    .filter((r) => r.episode.podcast?.slug);
}

const episodeHref = (e: any) => `/podcasts/${e.podcast?.slug}/episodes/${e.slug}`;

// Favorites/watchlist moved into the profile favorites card's Episodes
// quadrant (FanProfileView) — this component now renders only the comments
// and ratings/reviews sections.
export function EpisodeActivitySections({ profileId }: { profileId: string }) {
  const { data } = useSWR<ActivityData>(
    profileId ? `/api/v2/episode-activity/${profileId}` : null,
    episodePublicFetch,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  const notes = normalize(data?.notes ?? []);
  const ratings = normalize(data?.ratings ?? []);

  if (ratings.length === 0 && notes.length === 0) return null;

  return (
    <>
      {notes.length > 0 && (
        <section className="mb-8">
          <div className="rounded-xl border border-border bg-white dark:bg-dld-white/[0.02] p-6">
            <V3SectionHeader
              title="Episode comments"
              rightContent={
                <span className="rounded-full bg-teal-500/10 px-2 py-0.5 text-xs font-semibold text-teal-500">
                  {notes.length}
                </span>
              }
            >
              <div className="space-y-3">
                {notes.map((n, i) => (
                  <GlassCard key={`${n.episode.id}-${i}`} className="p-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <NextLink
                        href={episodeHref(n.episode)}
                        className="text-sm font-semibold hover:text-dld-violet"
                      >
                        {n.episode.title}
                      </NextLink>
                      {n.timestamp_ms !== null && (
                        <NextLink
                          href={buildMomentPath(
                            n.episode.podcast.slug,
                            n.episode.slug,
                            Math.floor(n.timestamp_ms / 1000)
                          )}
                          className="font-mono text-xs text-teal-500 border border-teal-500/30 rounded px-1.5 py-0.5 hover:bg-teal-500/10 transition-colors"
                        >
                          @ {formatMs(n.timestamp_ms)}
                        </NextLink>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{n.content}</p>
                  </GlassCard>
                ))}
              </div>
            </V3SectionHeader>
          </div>
        </section>
      )}

      {ratings.length > 0 && (
        <section className="mb-8">
          <div className="rounded-xl border border-border bg-white dark:bg-dld-white/[0.02] p-6">
            <V3SectionHeader title="Ratings & reviews">
              <div className="space-y-3">
                {ratings.map((r) => (
                  <GlassCard key={r.episode.id} className="p-4">
                    <NextLink
                      href={episodeHref(r.episode)}
                      className="text-sm font-semibold hover:text-dld-violet"
                    >
                      {r.episode.title}
                    </NextLink>
                    <StarRating value={r.stars} className="ml-2 align-middle" />
                    {r.review ? (
                      <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{r.review}</p>
                    ) : null}
                  </GlassCard>
                ))}
              </div>
            </V3SectionHeader>
          </div>
        </section>
      )}
    </>
  );
}
