import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { addManager, listManagers, removeManager, type PodcastManager } from "@/services/podcasts";
import { requireHubRole, type HubActor } from "../actor";

/**
 * The hub's Managers panel: a podcast page's managers, listed, added and removed by a dLogos admin
 * or an existing manager of the show. The grant is checked here; the rows are `services/podcasts`'.
 */

/** The podcast a Managers call is about: only a podcast page has managers. */
function podcastOf(ref: HubEntityRef): string {
  if (ref.kind !== "podcast" || !ref.podcastId) throw new AppError("invalid_input", { details: { reason: "not_a_podcast_page" } });
  return ref.podcastId;
}

export async function listHubManagers(db: Db, input: { ref: HubEntityRef; actor: HubActor }): Promise<PodcastManager[]> {
  const podcastId = podcastOf(input.ref);
  await requireHubRole(db, { actor: input.actor, podcastId });
  return listManagers(db, { podcastId });
}

export async function addHubManager(db: Db, input: { ref: HubEntityRef; email: string; actor: HubActor }): Promise<PodcastManager> {
  const podcastId = podcastOf(input.ref);
  await requireHubRole(db, { actor: input.actor, podcastId });
  return addManager(db, { podcastId, email: input.email, addedByEmail: input.actor.email });
}

export async function removeHubManager(db: Db, input: { ref: HubEntityRef; email: string; actor: HubActor }): Promise<{ email: string }> {
  const podcastId = podcastOf(input.ref);
  await requireHubRole(db, { actor: input.actor, podcastId });
  return removeManager(db, { podcastId, email: input.email });
}
