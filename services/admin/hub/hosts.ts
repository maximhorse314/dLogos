import type { Db } from "@/db/client";
import { createHostProfile, type PersonRow } from "@/services/profiles";
import { requireHubRole, type HubActor } from "../actor";

/**
 * A host card's "Add manually" in the hub's host editor: the person for a name, an optional X handle
 * and photo (found when the handle already has a profile, else a new reserved profile). The grant
 * is checked here (an admin, or a manager of this podcast); the profile is `services/profiles`'.
 * Indexing a new person for search is the caller's effect.
 */
export interface HubHostProfile {
  id: string;
  slug: string;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  image_url: string | null;
}

const hostOf = (p: PersonRow): HubHostProfile => ({
  id: p.id,
  slug: p.slug,
  first_name: p.first_name,
  last_name: p.last_name,
  x_handle: p.x_handle,
  image_url: p.image_url,
});

export async function createHubHost(
  db: Db,
  input: { podcastId: string; name: string; xHandle: string | null; imageUrl: string | null; actor: HubActor },
): Promise<{ created: boolean; profile: HubHostProfile }> {
  await requireHubRole(db, { actor: input.actor, podcastId: input.podcastId });
  const { person, created } = await createHostProfile(db, { name: input.name, xHandle: input.xHandle, imageUrl: input.imageUrl });
  return { created, profile: hostOf(person) };
}
