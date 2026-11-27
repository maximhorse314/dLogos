import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { getPodcastGate } from "@/services/podcasts";
import type { PodcastGate } from "@/services/podcasts/types";
import { requireHubRole, type HubActor } from "../actor";

/**
 * A podcast page's row as the hub's manage and seed modals edit it (description, categories, tags,
 * social links, hosts, page config): `services/podcasts` `getPodcastGate`, behind the grant. A dLogos
 * admin or a manager of that show passes.
 */
export async function hubPodcast(db: Db, input: { slug: string; actor: HubActor }): Promise<PodcastGate> {
  const podcast = await getPodcastGate(db, { slug: input.slug });
  if (!podcast) throw new AppError("not_found", { details: { reason: "no_podcast" } });
  await requireHubRole(db, { actor: input.actor, podcastId: podcast.id });
  return podcast;
}
