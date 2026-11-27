import type { Db } from "@/db/client";
import { listCatalysts } from "@/services/catalysts";
import { listEmbeddedMedia, type EmbeddedListQuery } from "@/services/media";
import { requireHubRole, type HubActor } from "../actor";

/**
 * Manage's lists that a page also shows, read through the hub's grant (a dLogos address, or a
 * manager of the page's podcast). The rows are the owning services'.
 */

/** Key Catalysts: the nomination's whole catalyst list (`services/catalysts`). */
export async function hubKeyCatalysts(db: Db, input: { podcastId: string; profileId: string; actor: HubActor }) {
  await requireHubRole(db, { actor: input.actor, podcastId: input.podcastId });
  return listCatalysts(db, { podcastId: input.podcastId, nomineeProfileId: input.profileId });
}

/** "What People Are Saying", Community Highlights, Deep Dive links: a page's embedded media (`services/media`). */
export async function hubEmbeddedMedia(db: Db, input: EmbeddedListQuery & { actor: HubActor }) {
  const { actor, ...query } = input;
  await requireHubRole(db, { actor, podcastId: query.podcastId });
  return listEmbeddedMedia(db, query);
}
