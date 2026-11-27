"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { logEvent } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { hubEpisodeProcessing } from "@/services/admin";
import {
  listRssEpisodes,
  requestEpisodeBreakdown,
  type BreakdownRequest,
  type EpisodeProcessingState,
  type RssEpisodePage,
} from "@/services/episodes";
import { HUB_MESSAGES } from "./guard";

/**
 * THE ADMIN HUB'S EPISODE ACTIONS (Manage's Featured Episode and Episode Taxonomy sections) over
 * `services/episodes`: an episode's breakdown status, asking for its breakdown (dLogos admins
 * only: transcription and LLM spend), and a show's episodes for the picker. The status is a hub read
 * (`auth: "hub"`, the caller's access token); the list is public data (it was a public read).
 */

const EpisodeInput = z.object({ episodeId: z.string().uuid() });

/**
 * Where the episode is in the worker pipeline: the transcript status, the breakdown flag, the latest
 * job per type. A failed job's worker text stays in the server log; the client gets the stable code
 * `breakdown_failed` in its place.
 */
export async function episodeBreakdownStatusAction(token: unknown, raw: unknown): Promise<Envelope<EpisodeProcessingState>> {
  try {
    const { input, admin } = await guard(raw, { schema: EpisodeInput, auth: "hub", token, limit: { key: "/api/v2/episodes/[id]/generate", max: 60 }, messages: HUB_MESSAGES });
    const reply = await callService(hubEpisodeProcessing, { ...input, actor: admin! }, (r) => {
      if (!r.ok) return { message: "Couldn't check the breakdown. Try again." };
      const failed = r.data.jobs.filter((j) => j.error);
      if (failed.length) logEvent("warn", "[episode breakdown] worker job failed", { episodeId: input.episodeId, jobs: failed.map((j) => `${j.job_type}: ${j.error}`) });
      return { data: { ...r.data, jobs: r.data.jobs.map((j) => ({ ...j, error: j.error ? "breakdown_failed" : null })) } };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Queues the episode's transcript and breakdown on the on-demand lane (`requestEpisodeBreakdown`); a live job makes it a no-op, a live sweep chain is asked for the breakdown. */
export async function requestEpisodeBreakdownAction(token: unknown, raw: unknown): Promise<Envelope<BreakdownRequest>> {
  try {
    const { input } = await guard(raw, {
      schema: EpisodeInput,
      auth: "admin",
      token,
      limit: { key: "/api/v2/episodes/[id]/generate:post", max: 5 },
      messages: { forbidden: "Only dLogos admins can generate breakdowns. Ask the dLogos team." },
    });
    const reply = await callService(requestEpisodeBreakdown, input, (r) => {
      if (!r.ok) return { message: r.error.code === "episode_not_found" ? undefined : "Couldn't queue the breakdown. Try again." };
      return {
        message: r.data.already ? "A breakdown is already being generated for this episode." : "Breakdown queued. It will appear on the podcast page when it's done.",
      };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ListInput = z.object({
  podcastId: z.string().uuid(),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(50).default(10),
});

/**
 * One page of a show's episodes (synced rows first, else its live feed). Read only: the podcast
 * page's visits keep the catalog synced (`SideEffectsRegion`), so the picker needs no sync of its own.
 */
export async function listPodcastEpisodesAction(raw: unknown): Promise<Envelope<RssEpisodePage>> {
  try {
    const { input } = await guard(raw, { schema: ListInput, limit: { key: "/api/v2/podcasts/[id]/episodes-rss", max: 60 } });
    const reply = await callService(listRssEpisodes, input, (r) => {
      if (!r.ok) return { message: r.error.code === "podcast_not_found" ? undefined : "Couldn't load the episodes. Try again." };
      return {};
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
