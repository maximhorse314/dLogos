import { after } from "next/server";
import { z } from "zod";
import { guardRequest, ok, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { logEvent, reportError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { listVideoWatchShows, syncPodcastCatalogs } from "@/services/episodes";
import { submitEpisodeVideoResolve } from "@/services/opsRunner";

/**
 * POST /api/v2/admin/episodes/sync-watched: refresh the watched shows' catalogs, then ask
 * ops-runner to resolve videos for whatever arrived. The leg that makes "did a new episode drop"
 * a scheduled fact rather than a side effect of traffic (catalog sync is otherwise read-driven).
 *
 * The watched shows are the video watch set, `podcast_tracking.resolve_video` (`listVideoWatchShows`).
 * Bounded: the `limit` stalest watched shows per call (feeds are megabytes); a scheduler calls it
 * repeatedly and `last_episodes_synced_at` ordering walks the set. Acks fast (202) and syncs after
 * the response: the Supabase Edge gateway cuts an idle request at 150 s and pg_cron never waits.
 * The video resolve is best-effort after the syncs: the next sweep re-queues it.
 *
 * Two callers, two auths: the scheduler (pg_cron → `episode-video-sweep-trigger`) sends `x-api-key`
 * (`WORKER_API_KEY`, fail-closed); an admin sends their access token. The header's presence picks
 * the path, so a wrong key is a 401, never a login prompt aimed at a cron job.
 */

const Body = z.object({
  /** Shows to sync in this call. Small by default: feeds are big. */
  limit: z.number().int().min(1).max(50).optional(),
  /** Skip the ops-runner hand-off (sync only). */
  resolveVideos: z.boolean().optional(),
});

const DEFAULT_LIMIT = 10;
const BASE = { schema: Body, methods: ["POST"], messages: { invalid_input: "Those sync options aren't valid." } } satisfies RouteGuardConfig<typeof Body>;
const SCHEDULER: RouteGuardConfig<typeof Body> = { ...BASE, auth: "apiKey", apiKey: { header: "x-api-key", env: "WORKER_API_KEY" }, cors: false, origin: false, bots: false };
const ADMIN: RouteGuardConfig<typeof Body> = { ...BASE, auth: "admin" };

// Ten serial RSS syncs do not fit the default function timeout; this caps the work after the 202.
export const maxDuration = 300;

export async function POST(request: Request) {
  const config = request.headers.get("x-api-key") ? SCHEDULER : ADMIN;
  try {
    const { input } = await guardRequest(request, config);
    const limit = input.limit ?? DEFAULT_LIMIT;
    const resolveAfter = input.resolveVideos !== false;
    const reply = await callService(listVideoWatchShows, { limit }, (r) => {
      if (!r.ok) return { message: "Couldn't load the watched shows. Please try again." };
      const shows = r.data;
      after(async () => {
        const { data: batch } = await callService(syncPodcastCatalogs, { shows });
        if (resolveAfter && batch.synced > 0) {
          // Best-effort: the catalogs are refreshed either way; the next sweep re-queues the resolve.
          await submitEpisodeVideoResolve({ maxPodcasts: limit }).catch((error: unknown) => reportError(error, { where: "sync-watched video resolve" }));
        }
        const failed = batch.failures.map((f) => `${f.name ?? f.podcast_id}: ${f.error}`).join("; ");
        logEvent("info", `[sync-watched] batch finished: ${batch.synced}/${shows.length} synced, ${batch.episodes} episodes${failed ? `, failures: ${failed}` : ""}`);
      });
      return {
        data: { attempted: shows.length, started: true, shows: shows.map((s) => s.name ?? null) },
        message: `Syncing ${shows.length} watched shows in the background.`,
      };
    });
    return toResponse(ok(reply), { status: 202 });
  } catch (error) {
    return toResponse(error);
  }
}
