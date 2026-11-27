import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { getNominationMetadata, listNominationUpdates, type NominationMetadata, type NominationUpdatesPage } from "@/services/nominations";
import { managedPodcastId, requireHubRole, type HubActor } from "../actor";

/**
 * A nomination page's own rows as the manage and seed modals edit them (why it matters, tags, the
 * updates): `services/nominations`, behind the grant (an admin, or a manager of the show). The
 * nominee is named by profile id, never a handle.
 */
type PageTarget = { ref: HubEntityRef; actor: HubActor };

async function pairOf(db: Db, { ref, actor }: PageTarget) {
  if (ref.kind !== "nomination" || !ref.podcastId || !ref.profileId) throw new AppError("invalid_input", { details: { reason: "not_a_nomination_page" } });
  await requireHubRole(db, { actor, podcastId: managedPodcastId(ref) });
  return { podcastId: ref.podcastId, nomineeProfileId: ref.profileId };
}

export async function hubNominationMetadata(db: Db, input: PageTarget): Promise<NominationMetadata> {
  return getNominationMetadata(db, { pair: await pairOf(db, input) });
}

export async function hubNominationUpdates(db: Db, input: PageTarget): Promise<NominationUpdatesPage> {
  return listNominationUpdates(db, { pair: await pairOf(db, input) });
}
