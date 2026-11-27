import type { Db } from "@/db/client";
import { getEpisodeProcessing, getFeaturedEpisodesForEdit, type EpisodeProcessingState, type FeaturedEpisodesForEdit } from "@/services/episodes";
import { ANY_PODCAST, requireHubRole, type HubActor } from "../actor";

/**
 * Manage's Featured Episode reads, through the hub's grant: the show's featured episodes with their
 * whole breakdown (a dLogos admin or that show's manager), and one episode's pipeline state (any hub
 * caller; job ids and states name no page). The rows are `services/episodes`'.
 */

export async function hubFeaturedEpisodes(db: Db, input: { podcastId: string; actor: HubActor }): Promise<FeaturedEpisodesForEdit> {
  await requireHubRole(db, { actor: input.actor, podcastId: input.podcastId });
  return getFeaturedEpisodesForEdit(db, { podcastId: input.podcastId });
}

export async function hubEpisodeProcessing(db: Db, input: { episodeId: string; actor: HubActor }): Promise<EpisodeProcessingState> {
  await requireHubRole(db, { actor: input.actor, podcastId: ANY_PODCAST });
  return getEpisodeProcessing(db, { episodeId: input.episodeId });
}
