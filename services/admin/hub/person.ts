import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { getPerson, type PublicPerson } from "@/services/profiles";
import { requireHubRole, type HubActor } from "../actor";

/**
 * A speaker page's profile as the hub's manage and seed modals edit it (bio, categories, tags,
 * social links, page config): `services/profiles` `getPerson`, behind the grant. A speaker page
 * belongs to no podcast, so only a dLogos admin passes.
 */
export async function hubPerson(db: Db, input: { identifier: string; actor: HubActor }): Promise<PublicPerson> {
  await requireHubRole(db, { actor: input.actor, podcastId: null });
  const person = await getPerson(db, { identifier: input.identifier });
  if (!person) throw new AppError("not_found", { details: { reason: "no_person" } });
  return person;
}
