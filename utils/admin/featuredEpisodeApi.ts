// utils/admin/featuredEpisodeApi.ts
//
// The admin's featured-episode reads and the one action outside the manage save:
// asking the episode worker to generate a breakdown. Saves (the featured flag, the
// edited breakdown) go through the manage save action like every other section.

import type { FeaturedEpisodesForEdit } from "@/services/episodes";
import { getFEAccessToken } from "@/utils/auth";
import { refreshResource, useResource } from "@/components/admin/hub/data/hubResource";
import { featuredEpisodesForEditAction } from "@/app/_shared/admin/seedingActions";
import { episodeBreakdownStatusAction, requestEpisodeBreakdownAction } from "@/app/_shared/admin/episodeActions";

// Both featured sections load on the same Manage open (and reload after the same
// save), so they share one request per podcast while it is in flight.
const inFlight = new Map<string, Promise<FeaturedEpisodesForEdit>>();

export function fetchFeaturedForEdit(podcastId: string, accessToken: string | null): Promise<FeaturedEpisodesForEdit> {
  const pending = inFlight.get(podcastId);
  if (pending) return pending;
  const request = featuredEpisodesForEditAction(accessToken, podcastId)
    .then((json) => {
      if (!json.success || !json.data) throw new Error(json.message || json.error || "Couldn't load the featured episode — try again.");
      return json.data;
    })
    .finally(() => inFlight.delete(podcastId));
  inFlight.set(podcastId, request);
  return request;
}

/** `error` is the stable code `breakdown_failed` for a failed job (the worker's text stays in the server log). */
export type BreakdownJob = { job_type: string; status: "queued" | "running" | "done" | "failed"; error: string | null };
export type BreakdownStatus = { transcript_status: string; has_breakdown: boolean; jobs: BreakdownJob[] };

/** The episode's pipeline state (`episodeBreakdownStatusAction`, a hub read). Throws the failure's code. */
export async function fetchBreakdownStatus(episodeId: string, accessToken: string | null): Promise<BreakdownStatus> {
  const result = await episodeBreakdownStatusAction(accessToken, { episodeId });
  if (!result.success) throw new Error(result.error);
  return result.data as BreakdownStatus;
}

/**
 * Queue the episode's breakdown (`requestEpisodeBreakdownAction`, dLogos admins only) on the
 * on-demand lane: a transcript job that chains breakdown → fact check, or only the breakdown when the
 * transcript is ready; a live chain is upgraded to end in the breakdown, and an already live job makes
 * this a no-op (`already: true`). Nothing here waits for it. Throws the failure's code (`forbidden` for a
 * podcast manager).
 */
export async function requestBreakdown(episodeId: string, accessToken: string | null): Promise<{ queued: boolean; already: boolean }> {
  const result = await requestEpisodeBreakdownAction(accessToken, { episodeId });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

/** A live (queued / running) job on the episode, if any. */
export function liveJob(status: BreakdownStatus | null): BreakdownJob | undefined {
  return status?.jobs.find((j) => j.status === "queued" || j.status === "running");
}

const breakdownKey = (episodeId: string) => `episode:${episodeId}:breakdown`;
const loadBreakdown = (episodeId: string) => () => getFEAccessToken().then((token) => fetchBreakdownStatus(episodeId, token));

/**
 * An episode's breakdown state, shared by everything in Manage that shows or acts on it (the pick's
 * status line, the section footer's Generate button): read once and on an explicit `refresh`, no
 * polling (generation takes minutes and lands on the page by itself). Read it with `use(promise)`
 * inside a `HubBoundary`.
 */
export function useBreakdownStatus(episodeId: string) {
  return useResource(breakdownKey(episodeId), loadBreakdown(episodeId));
}

/** Queue the breakdown (dLogos admins only), then re-read the state. */
export async function generateBreakdown(episodeId: string): Promise<{ queued: boolean; already: boolean }> {
  try {
    return await requestBreakdown(episodeId, await getFEAccessToken());
  } finally {
    void refreshResource(breakdownKey(episodeId), loadBreakdown(episodeId)).catch(() => undefined);
  }
}
